import { randomUUID } from 'node:crypto';
import { readFile, readdir, stat, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, posix, win32 } from 'node:path';

export const STORAGE_MARKER = 'migrated-storage-v1.json';
export const MAX_SETTINGS_BYTES = 16 * 1024 * 1024;
export const MAX_LEVELDB_FILE_BYTES = 64 * 1024 * 1024;
export const DEFAULT_LEGACY_ORIGINS = ['file://', 'http://tauri.localhost', 'https://tauri.localhost'];
const LEVELDB_TABLE_MAGIC = 0xdb4775248b80fb57n;
const utf8Decoder = new TextDecoder('utf-8');
const utf16LeDecoder = new TextDecoder('utf-16le');

export function validateStorageSnapshot(value: unknown): Record<string, string> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('Expected an exported localStorage object');
	}
	const entries = Object.entries(value as Record<string, unknown>);
	if (
		entries.length > 10_000
		|| entries.some(([key, item]) => !key.startsWith('omega-') || key.length > 1024 || typeof item !== 'string')
	) {
		throw new Error('Invalid Ômega settings export');
	}
	if (Buffer.byteLength(JSON.stringify(value)) > MAX_SETTINGS_BYTES) {
		throw new Error('Settings export is too large');
	}
	return Object.fromEntries(entries) as Record<string, string>;
}

export async function readSettingsImport(argv: string[]): Promise<Record<string, string> | null> {
	let path: string | undefined;
	const index = argv.indexOf('--import-settings');
	if (index >= 0) {
		path = argv[index + 1];
	} else {
		const inline = argv.find(arg => arg.startsWith('--import-settings='));
		if (!inline) return null;
		path = inline.slice('--import-settings='.length);
	}
	if (!path) throw new Error('Invalid settings import file');
	const info = await stat(path);
	if (!info.isFile() || info.size > MAX_SETTINGS_BYTES) {
		throw new Error('Invalid settings import file');
	}
	return validateStorageSnapshot(JSON.parse(await readFile(path, 'utf8')));
}

const readVarint = (bytes: Uint8Array, cursor: { at: number }): number => {
	let result = 0;
	let shift = 0;
	for (let i = 0; i < 5; i++) {
		if (cursor.at >= bytes.length) throw new Error('Truncated LevelDB varint');
		const byte = bytes[cursor.at++]!;
		result |= (byte & 0x7f) << shift;
		if ((byte & 0x80) === 0) return result >>> 0;
		shift += 7;
	}
	throw new Error('Invalid LevelDB varint');
};

const readVarint64 = (bytes: Uint8Array, cursor: { at: number }): number => {
	let result = 0n;
	let shift = 0n;
	for (let i = 0; i < 10; i++) {
		if (cursor.at >= bytes.length) throw new Error('Truncated LevelDB varint64');
		const byte = bytes[cursor.at++]!;
		result |= BigInt(byte & 0x7f) << shift;
		if ((byte & 0x80) === 0) return Number(result);
		shift += 7n;
	}
	throw new Error('Invalid LevelDB varint64');
};

const snappyDecompress = (input: Uint8Array): Uint8Array => {
	const cursor = { at: 0 };
	const expected = readVarint(input, cursor);
	if (expected > MAX_SETTINGS_BYTES) throw new Error('Snappy block exceeds size limit');
	const output = new Uint8Array(expected);
	let out = 0;
	while (cursor.at < input.length) {
		const tag = input[cursor.at++]!;
		const kind = tag & 0x03;
		if (kind === 0) {
			let length = tag >> 2;
			if (length < 60) {
				length += 1;
			} else {
				const extra = length - 59;
				if (cursor.at + extra > input.length) throw new Error('Truncated snappy literal length');
				length = 0;
				for (let i = 0; i < extra; i++) length |= input[cursor.at++]! << (8 * i);
				length = (length >>> 0) + 1;
			}
			if (length <= 0 || cursor.at + length > input.length || out + length > output.length) throw new Error('Invalid snappy literal');
			output.set(input.subarray(cursor.at, cursor.at + length), out);
			cursor.at += length;
			out += length;
			continue;
		}
		let length = 0;
		let offset = 0;
		if (kind === 1) {
			if (cursor.at + 1 > input.length) throw new Error('Truncated snappy copy');
			length = 4 + ((tag >> 2) & 0x07);
			offset = ((tag & 0xe0) << 3) | input[cursor.at++]!;
		} else if (kind === 2) {
			if (cursor.at + 2 > input.length) throw new Error('Truncated snappy copy');
			length = 1 + (tag >> 2);
			offset = input[cursor.at]! | (input[cursor.at + 1]! << 8);
			cursor.at += 2;
		} else {
			if (cursor.at + 4 > input.length) throw new Error('Truncated snappy copy');
			length = 1 + (tag >> 2);
			offset = (input[cursor.at]! | (input[cursor.at + 1]! << 8) | (input[cursor.at + 2]! << 16) | (input[cursor.at + 3]! << 24)) >>> 0;
			cursor.at += 4;
		}
		if (offset <= 0 || offset > out || out + length > output.length) throw new Error('Invalid snappy copy');
		for (let i = 0; i < length; i++) {
			output[out] = output[out - offset]!;
			out++;
		}
	}
	if (out !== expected) throw new Error('Truncated snappy block');
	return output;
};

const readBlock = (file: Uint8Array, offset: number, size: number): Uint8Array => {
	if (offset < 0 || size < 0 || offset + size + 5 > file.length) throw new Error('Invalid LevelDB block handle');
	const raw = file.subarray(offset, offset + size);
	const compression = file[offset + size]!;
	if (compression === 0) return raw;
	if (compression === 1) return snappyDecompress(raw);
	throw new Error(`Unsupported LevelDB compression ${compression}`);
};

type LevelEntry = { key: Uint8Array; value?: Uint8Array; deleted: boolean; seq: number };

const parseDataBlock = (block: Uint8Array): LevelEntry[] => {
	if (block.length < 4) return [];
	const numRestarts = new DataView(block.buffer, block.byteOffset + block.length - 4, 4).getUint32(0, true);
	const restartOffset = block.length - 4 - numRestarts * 4;
	if (restartOffset < 0) throw new Error('Invalid LevelDB restart array');
	const cursor = { at: 0 };
	let previous = new Uint8Array(0);
	const entries: LevelEntry[] = [];
	while (cursor.at < restartOffset) {
		const shared = readVarint(block, cursor);
		const nonShared = readVarint(block, cursor);
		const valueLength = readVarint(block, cursor);
		if (shared > previous.length || cursor.at + nonShared + valueLength > restartOffset) throw new Error('Invalid LevelDB block entry');
		const key = new Uint8Array(shared + nonShared);
		key.set(previous.subarray(0, shared), 0);
		key.set(block.subarray(cursor.at, cursor.at + nonShared), shared);
		cursor.at += nonShared;
		const value = block.slice(cursor.at, cursor.at + valueLength);
		cursor.at += valueLength;
		previous = key;
		if (key.length < 8) continue;
		const tag = new DataView(key.buffer, key.byteOffset + key.length - 8, 8).getBigUint64(0, true);
		const deleted = (tag & 0xffn) === 0n;
		const seq = Number(tag >> 8n);
		entries.push({ key: key.slice(0, key.length - 8), value: deleted ? undefined : value, deleted, seq });
	}
	return entries;
};

const parseTableFile = (file: Uint8Array): LevelEntry[] => {
	if (file.length < 48) return [];
	const footer = file.subarray(file.length - 48);
	const magic = new DataView(footer.buffer, footer.byteOffset + 40, 8).getBigUint64(0, true);
	if (magic !== LEVELDB_TABLE_MAGIC) return [];
	const cursor = { at: 0 };
	try {
		readVarint64(footer, cursor); // metaindex offset
		readVarint64(footer, cursor); // metaindex size
		const indexOffset = readVarint64(footer, cursor);
		const indexSize = readVarint64(footer, cursor);
		const indexBlock = readBlock(file, indexOffset, indexSize);
		const indexEntries = parseDataBlock(indexBlock);
		const entries: LevelEntry[] = [];
		for (const entry of indexEntries) {
			if (!entry.value) continue;
			const handle = { at: 0 };
			const offset = readVarint64(entry.value, handle);
			const size = readVarint64(entry.value, handle);
			entries.push(...parseDataBlock(readBlock(file, offset, size)));
		}
		return entries;
	} catch {
		return [];
	}
};

const parseLogFile = (file: Uint8Array): LevelEntry[] => {
	const entries: LevelEntry[] = [];
	const blockSize = 32768;
	let record = new Uint8Array(0);
	let inRecord = false;
	const append = (fragment: Uint8Array) => {
		if (record.length + fragment.length > MAX_SETTINGS_BYTES) {
			record = new Uint8Array(0);
			inRecord = false;
			return;
		}
		const next = new Uint8Array(record.length + fragment.length);
		next.set(record, 0);
		next.set(fragment, record.length);
		record = next;
	};
	const flushRecord = () => {
		const bytes = record;
		record = new Uint8Array(0);
		inRecord = false;
		if (bytes.length < 12) return;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const baseSeq = Number(view.getBigUint64(0, true));
		const count = view.getUint32(8, true);
		const cursor = { at: 12 };
		for (let i = 0; i < count && cursor.at < bytes.length; i++) {
			const tag = bytes[cursor.at++]!;
			if (tag !== 0 && tag !== 1) break;
			let key: Uint8Array;
			let value: Uint8Array | undefined;
			try {
				const keyLength = readVarint(bytes, cursor);
				if (cursor.at + keyLength > bytes.length) break;
				key = bytes.slice(cursor.at, cursor.at + keyLength);
				cursor.at += keyLength;
				if (tag === 1) {
					const valueLength = readVarint(bytes, cursor);
					if (cursor.at + valueLength > bytes.length) break;
					value = bytes.slice(cursor.at, cursor.at + valueLength);
					cursor.at += valueLength;
				}
			} catch {
				break;
			}
			entries.push({ key, value, deleted: tag === 0, seq: baseSeq + i });
		}
	};
	for (let blockStart = 0; blockStart < file.length; blockStart += blockSize) {
		const blockEnd = Math.min(file.length, blockStart + blockSize);
		let at = blockStart;
		while (at + 7 <= blockEnd) {
			const length = file[at + 4]! | (file[at + 5]! << 8);
			const type = file[at + 6]!;
			at += 7;
			if (type === 0 || at + length > blockEnd) break;
			const fragment = file.subarray(at, at + length);
			at += length;
			if (type === 1) {
				record = new Uint8Array(0);
				inRecord = true;
				append(fragment);
				if (inRecord) flushRecord();
			} else if (type === 2) {
				record = new Uint8Array(0);
				inRecord = true;
				append(fragment);
			} else if (type === 3) {
				if (inRecord) append(fragment);
			} else if (type === 4) {
				if (inRecord) {
					append(fragment);
					if (inRecord) flushRecord();
				}
			}
		}
	}
	return entries;
};

const decodeUtf16Le = (bytes: Uint8Array): string => {
	const view = new Uint8Array(bytes.length - (bytes.length % 2));
	view.set(bytes.subarray(0, view.length));
	return utf16LeDecoder.decode(view);
};

const decodeLocalStorageValue = (raw: Uint8Array): string | null => {
	if (raw.length === 0) return '';
	const variant = raw[0];
	const body = raw.subarray(1);
	if (variant === 0) return decodeUtf16Le(body);
	if (variant === 1) return Buffer.from(body).toString('latin1');
	return null;
};

const decodeLocalStorageKey = (raw: Uint8Array, origins: string[]): string | null => {
	if (raw.length < 3 || raw[0] !== 0x5f) return null;
	const originEnd = raw.indexOf(0, 1);
	if (originEnd < 0 || originEnd + 2 >= raw.length) return null;
	const origin = utf8Decoder.decode(raw.subarray(1, originEnd));
	if (!origins.includes(origin)) return null;
	const encoding = raw[originEnd + 1];
	const keyBytes = raw.subarray(originEnd + 2);
	let name: string;
	if (encoding === 0x01) name = Buffer.from(keyBytes).toString('latin1');
	else if (encoding === 0x00) name = decodeUtf16Le(keyBytes);
	else return null;
	return name.startsWith('omega-') ? name : null;
};

export const extractLevelDbEntries = (files: Array<{ name: string; bytes: Uint8Array }>): LevelEntry[] => {
	const latest = new Map<string, LevelEntry>();
	const decodedName = (key: Uint8Array) => Buffer.from(key).toString('base64');
	for (const file of files) {
		const entries = file.name.endsWith('.ldb') || file.name.endsWith('.sst')
			? parseTableFile(file.bytes)
			: file.name.endsWith('.log') ? parseLogFile(file.bytes) : [];
		for (const entry of entries) {
			const id = decodedName(entry.key);
			const present = latest.get(id);
			if (!present || entry.seq >= present.seq) latest.set(id, entry);
		}
	}
	return [...latest.values()];
};

export const extractLegacyStorage = async (
	profileDir: string,
	origins: string[] = DEFAULT_LEGACY_ORIGINS,
): Promise<Record<string, string> | null> => {
	if (!profileDir || !existsSync(profileDir)) return null;
	let names: string[] = [];
	try {
		names = await readdir(profileDir);
	} catch {
		return null;
	}
	const latest = new Map<string, LevelEntry>();
	const decodedName = (key: Uint8Array) => Buffer.from(key).toString('base64');
	for (const name of names.sort()) {
		if (!name.endsWith('.log') && !name.endsWith('.ldb') && !name.endsWith('.sst')) continue;
		const fullPath = join(profileDir, name);
		try {
			const info = await stat(fullPath);
			if (!info.isFile() || info.size > MAX_LEVELDB_FILE_BYTES) continue;
			const bytes = new Uint8Array(await readFile(fullPath));
			const entries = name.endsWith('.ldb') || name.endsWith('.sst') ? parseTableFile(bytes) : parseLogFile(bytes);
			for (const entry of entries) {
				const id = decodedName(entry.key);
				const present = latest.get(id);
				if (!present || entry.seq >= present.seq) latest.set(id, entry);
			}
		} catch {}
	}
	const snapshot: Record<string, string> = {};
	for (const entry of latest.values()) {
		if (entry.deleted || !entry.value) continue;
		const key = decodeLocalStorageKey(entry.key, origins);
		if (!key) continue;
		const value = decodeLocalStorageValue(entry.value);
		if (value !== null) snapshot[key] = value;
	}
	if (Object.keys(snapshot).length === 0) return null;
	return validateStorageSnapshot(snapshot);
};

export const legacyProfileDirectory = (
	options: { platform?: NodeJS.Platform; home?: string; env?: Record<string, string | undefined>; identifier?: string } = {},
): string => {
	const platform = options.platform ?? process.platform;
	const home = options.home ?? process.env['HOME'] ?? process.env['USERPROFILE'] ?? '';
	if (platform === 'win32') {
		const env = options.env ?? process.env;
		const base = env['LOCALAPPDATA'] || win32.join(home, 'AppData', 'Local');
		return win32.join(base, options.identifier ?? 'com.omegastudy.app', 'EBWebView', 'Default', 'Local Storage', 'leveldb');
	}
	return posix.join(home, '.config', 'Ômega Notes', 'Local Storage', 'leveldb');
};

export type StorageMigrationOptions = {
	argv?: string[];
	platform?: NodeJS.Platform;
	home?: string;
	env?: Record<string, string | undefined>;
	dataDir: string;
	profileDir?: string;
	origins?: string[];
	autoMigrate?: boolean;
};

export class StorageMigration {
	#argv: string[];
	#platform: NodeJS.Platform;
	#home?: string;
	#env?: Record<string, string | undefined>;
	#dataDir: string;
	#profileDir?: string;
	#origins: string[];
	#autoMigrate: boolean;
	#markerPath: string;
	#snapshot: Record<string, string> | null = null;
	#explicit = false;
	#backedUp = false;

	constructor(options: StorageMigrationOptions) {
		this.#argv = options.argv ?? [];
		this.#platform = options.platform ?? process.platform;
		this.#home = options.home;
		this.#env = options.env;
		this.#dataDir = options.dataDir;
		this.#profileDir = options.profileDir;
		this.#origins = options.origins ?? DEFAULT_LEGACY_ORIGINS;
		this.#autoMigrate = options.autoMigrate ?? true;
		this.#markerPath = join(options.dataDir, STORAGE_MARKER);
	}

	async initialize(): Promise<void> {
		const explicit = await readSettingsImport(this.#argv);
		if (explicit) {
			this.#explicit = true;
			this.#snapshot = explicit;
			return;
		}
		if (!this.#autoMigrate || existsSync(this.#markerPath)) return;
		const profile = this.#profileDir ?? legacyProfileDirectory({ platform: this.#platform, home: this.#home, env: this.#env });
		try {
			this.#snapshot = await extractLegacyStorage(profile, this.#origins);
		} catch (error) {
			console.error('Automatic legacy storage migration skipped:', error);
			this.#snapshot = null;
		}
	}

	snapshot(): Record<string, string> | null {
		return this.#snapshot ? { ...this.#snapshot } : null;
	}

	async backup(value: unknown): Promise<string> {
		if (!this.#snapshot) throw new Error('No settings import requested');
		if (this.#backedUp) throw new Error('Settings backup already created');
		const snapshot = validateStorageSnapshot(value);
		await mkdir(this.#dataDir, { recursive: true });
		const path = join(this.#dataDir, `settings-backup-${Date.now()}-${randomUUID()}.json`);
		await writeFile(path, JSON.stringify(snapshot), { mode: 0o600, flag: 'wx' });
		this.#backedUp = true;
		return path;
	}

	async complete(): Promise<void> {
		if (!this.#snapshot) return;
		await mkdir(this.#dataDir, { recursive: true });
		await writeFile(this.#markerPath, JSON.stringify({ version: 1, completedAt: new Date().toISOString(), explicit: this.#explicit }), { mode: 0o600 });
		this.#snapshot = null;
	}
}
