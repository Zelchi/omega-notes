import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const desktop = join(root, 'apps/desktop');
const tauri = join(desktop, 'bridge/tauri');
const mode = process.argv[2] === 'build' ? 'build' : 'dev';
const binaryName = 'omega-notes-backend.exe';
const source = process.env.OMEGA_BACKEND_BIN
    ? resolve(process.env.OMEGA_BACKEND_BIN)
    : join(desktop, 'backend-blood', binaryName);
if (!existsSync(source)) {
    console.error(`Binário Blood para Windows não encontrado: ${source}`);
    console.error('Defina OMEGA_BACKEND_BIN=/caminho/omega-notes-backend.exe (ou compile com blood build no Windows).');
    process.exit(1);
}
const stagedDir = join(tauri, 'binaries');
mkdirSync(stagedDir, { recursive: true });
const staged = join(stagedDir, binaryName);
copyFileSync(source, staged);
const args = mode === 'dev'
    ? ['tauri', 'dev', '--config', 'tauri.blood.conf.json', ...process.argv.slice(3)]
    : ['tauri', 'build', '--config', 'tauri.release.conf.json', '--config', 'tauri.blood.conf.json', ...process.argv.slice(3)];
const result = spawnSync('cargo', args, {
    cwd: tauri,
    stdio: 'inherit',
    env: { ...process.env, OMEGA_BACKEND: 'blood', OMEGA_BACKEND_BIN: staged },
});
process.exit(result.status ?? 1);
