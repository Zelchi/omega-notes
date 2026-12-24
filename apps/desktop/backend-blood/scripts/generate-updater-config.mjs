import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const desktop = resolve(root, '..');
const updater = JSON.parse(readFileSync(join(desktop, 'bridge/electron/updater.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8'));
const out = `namespace omega_notes.updater_config\n\npub const ENDPOINT: str = ${JSON.stringify(updater.endpoint)}\npub const PUBKEY: str = ${JSON.stringify(updater.pubkey)}\npub const CURRENT_VERSION: str = ${JSON.stringify(pkg.version)}\n`;
writeFileSync(join(root, 'src/updater_config.blood'), out);
