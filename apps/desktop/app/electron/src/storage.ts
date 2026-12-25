import { readFile, stat } from 'node:fs/promises';

const MAX_SETTINGS_BYTES = 16 * 1024 * 1024;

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
	const index = argv.indexOf('--import-settings');
	if (index < 0) return null;
	const path = argv[index + 1];
	if (!path || (await stat(path)).size > MAX_SETTINGS_BYTES) {
		throw new Error('Invalid settings import file');
	}
	return validateStorageSnapshot(JSON.parse(await readFile(path, 'utf8')));
}
