import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const desktop = resolve(root, '..');
const pubkey = readFileSync(join(desktop, 'app/key.txt'), 'utf8').trim();
const pkg = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8'));
const endpoint = `${pkg.homepage.replace(/\/+$/, '')}/releases/latest/download/native-latest.json`;
const out = `namespace omega_notes.updater_config\n\npub const ENDPOINT: str = ${JSON.stringify(endpoint)}\npub const PUBKEY: str = ${JSON.stringify(pubkey)}\npub const CURRENT_VERSION: str = ${JSON.stringify(pkg.version)}\n`;
writeFileSync(join(root, 'src/updater_config.blood'), out);
