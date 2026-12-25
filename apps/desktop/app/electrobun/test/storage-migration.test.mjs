import { test } from '../../../frontend/test/bun-test.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STORAGE_MARKER, StorageMigration, extractLegacyStorage, legacyProfileDirectory, readSettingsImport, validateStorageSnapshot } from '../src/bun/storage-migration.ts';
import { fileURLToPath } from 'node:url';

const varint = value => {
    const out = [];
    let remaining = value >>> 0;
    while (remaining >= 0x80) { out.push((remaining & 0x7f) | 0x80); remaining >>>= 7; }
    out.push(remaining);
    return out;
};

const put = (name, value, variant = 0) => {
    const key = Buffer.from(`_${ORIGIN}\0\x01${name}`, 'utf8');
    const body = variant === 0 ? Buffer.from(value, 'utf16le') : Buffer.from(value, 'latin1');
    return { tag: 1, key, value: Buffer.concat([Buffer.from([variant]), body]) };
};
let ORIGIN = 'file://';

const writeBatch = entries => {
    const payload = [];
    const header = Buffer.alloc(12);
    header.writeBigUInt64LE(1n, 0);
    header.writeUInt32LE(entries.length, 8);
    payload.push(...header);
    for (const entry of entries) {
        payload.push(entry.tag);
        payload.push(...varint(entry.key.length), ...entry.key);
        if (entry.tag === 1) payload.push(...varint(entry.value.length), ...entry.value);
    }
    const data = Buffer.from(payload);
    const record = Buffer.alloc(7 + data.length);
    record.writeUInt32LE(0, 0);
    record.writeUInt16LE(data.length, 4);
    record.writeUInt8(1, 6);
    data.copy(record, 7);
    return record;
};

const writeLog = async (directory, entries) => {
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, '000003.log'), writeBatch(entries));
};

const writeTable = async (directory, pairs) => {
    await mkdir(directory, { recursive: true });
    const encodeInternal = (key, seq) => {
        const tag = Buffer.alloc(8);
        tag.writeBigUInt64LE((BigInt(seq) << 8n) | 1n, 0);
        return Buffer.concat([Buffer.from(key), tag]);
    };
    const buildBlock = entries => {
        const body = [];
        let previous = Buffer.alloc(0);
        for (const [key, value] of entries) {
            let shared = 0;
            while (shared < previous.length && shared < key.length && previous[shared] === key[shared]) shared++;
            const suffix = key.subarray(shared);
            body.push(...varint(shared), ...varint(suffix.length), ...varint(value.length), ...suffix, ...value);
            previous = key;
        }
        const restart = Buffer.alloc(8);
        restart.writeUInt32LE(0, 0);
        restart.writeUInt32LE(1, 4);
        return Buffer.concat([Buffer.from(body), restart]);
    };
    const dataEntries = pairs.map(([key, value], index) => [encodeInternal(key, index + 1), Buffer.from(value)]);
    const dataBlock = buildBlock(dataEntries);
    const dataOffset = 0;
    const varint64 = value => {
        const out = [];
        let remaining = BigInt(value);
        while (remaining >= 0x80n) { out.push(Number(remaining & 0x7fn) | 0x80); remaining >>= 7n; }
        out.push(Number(remaining));
        return out;
    };
    const handleBuf = Buffer.from([...varint64(dataOffset), ...varint64(dataBlock.length)]);
    const indexBlock = buildBlock([[encodeInternal('', 0), handleBuf]]);
    const indexOffset = dataBlock.length + 5;
    const header = Buffer.from([...varint64(0), ...varint64(0), ...varint64(indexOffset), ...varint64(indexBlock.length)]);
    const footer = Buffer.alloc(48);
    header.copy(footer, 0);
    Buffer.from([0x57, 0xfb, 0x80, 0x8b, 0x24, 0x75, 0x47, 0xdb]).copy(footer, 40);
    const file = Buffer.concat([
        dataBlock, Buffer.from([0, 0, 0, 0, 0]),
        indexBlock, Buffer.from([0, 0, 0, 0, 0]),
        footer,
    ]);
    await writeFile(join(directory, '000004.ldb'), file);
};

test('extracts omega-* keys from a real Electron Linux LevelDB fixture', async () => {
    const fixture = fileURLToPath(new URL('./fixtures/electron-leveldb', import.meta.url));
    const snapshot = await extractLegacyStorage(fixture, ['file://']);
    assert.deepEqual(snapshot, {
        'omega-notes.settings.theme': 'dark',
        'omega-notes.settings.language': 'Português',
    });
});

test('extracts omega-* keys from Electron and WebView2 Chromium LevelDB logs and tables', async t => {
    const directory = await mkdtemp(join(tmpdir(), 'omega-migration-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    ORIGIN = 'file://';
    const electron = join(directory, 'linux-leveldb');
    await writeLog(electron, [
        put('omega-notes.settings.theme', 'light', 1),
        put('omega-notes.archive.vault', '{"folders":[{"id":"a","name":"Math"}]}', 1),
        put('unrelated-key', 'ignored', 1),
    ]);
    const electronSnapshot = await extractLegacyStorage(electron);
    assert.deepEqual(electronSnapshot, {
        'omega-notes.settings.theme': 'light',
        'omega-notes.archive.vault': '{"folders":[{"id":"a","name":"Math"}]}',
    });
    ORIGIN = 'http://tauri.localhost';
    const tauri = join(directory, 'win-leveldb');
    await writeLog(tauri, [
        put('omega-notes.settings.theme', 'dark', 1),
        put('omega-notes.settings.language', 'Português', 0),
    ]);
    const tauriSnapshot = await extractLegacyStorage(tauri);
    assert.equal(tauriSnapshot['omega-notes.settings.theme'], 'dark');
    assert.equal(tauriSnapshot['omega-notes.settings.language'], 'Português');
    ORIGIN = 'file://';
    const tableDir = join(directory, 'table-leveldb');
    const key = Buffer.from('_file://\0\x01omega-notes.settings.theme');
    await writeTable(tableDir, [[key, Buffer.concat([Buffer.from([1]), Buffer.from('sepia')])]]);
    assert.equal((await extractLegacyStorage(tableDir))['omega-notes.settings.theme'], 'sepia');
});

test('auto migration is one-shot, backs up with 0600 and honors explicit --import-settings', async t => {
    const directory = await mkdtemp(join(tmpdir(), 'omega-storage-migration-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const profile = join(directory, 'profile');
    ORIGIN = 'file://';
    await writeLog(profile, [put('omega-notes.settings.theme', 'light', 1)]);
    const dataDir = join(directory, 'data');
    const migration = new StorageMigration({ argv: [], platform: 'linux', profileDir: profile, dataDir });
    await migration.initialize();
    assert.deepEqual(migration.snapshot(), { 'omega-notes.settings.theme': 'light' });
    const backup = await migration.backup(migration.snapshot());
    // POSIX permission bits are not meaningful on Windows.
    if (process.platform !== 'win32') assert.equal((await stat(backup)).mode & 0o777, 0o600);
    await migration.complete();
    assert.equal(migration.snapshot(), null);
    assert.equal(JSON.parse(await readFile(join(dataDir, STORAGE_MARKER), 'utf8')).version, 1);
    const second = new StorageMigration({ argv: [], platform: 'linux', profileDir: profile, dataDir });
    await second.initialize();
    assert.equal(second.snapshot(), null);
    const explicitPath = join(directory, 'settings.json');
    await writeFile(explicitPath, JSON.stringify({ 'omega-notes.settings.theme': 'contrast' }));
    const explicit = new StorageMigration({ argv: ['--import-settings', explicitPath], profileDir: profile, dataDir });
    await explicit.initialize();
    assert.deepEqual(explicit.snapshot(), { 'omega-notes.settings.theme': 'contrast' });
    assert.deepEqual(await readSettingsImport(['--import-settings', explicitPath]), { 'omega-notes.settings.theme': 'contrast' });
});

test('storage validation and profile discovery reject invalid keys and use platform directories', () => {
    assert.throws(() => validateStorageSnapshot({ secret: 'value' }), /Invalid/);
    assert.throws(() => validateStorageSnapshot({ 'omega-notes.settings.theme': null }), /Invalid/);
    assert.equal(legacyProfileDirectory({ platform: 'linux', home: '/home/alice' }), '/home/alice/.config/Ômega Notes/Local Storage/leveldb');
    assert.equal(
        legacyProfileDirectory({ platform: 'win32', home: 'C:\\Users\\alice', env: { LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' } }),
        'C:\\Users\\alice\\AppData\\Local\\com.omegastudy.app\\EBWebView\\Default\\Local Storage\\leveldb',
    );
});
