import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || 'dev';
const explicitRuntime = ['electron', 'tauri', 'electrobun'].includes(target);
const runtime = explicitRuntime ? target : process.platform === 'linux' ? 'electron' : process.platform === 'win32' ? 'tauri' : null;
const mode = explicitRuntime ? process.argv[3] || 'dev' : target;
const extra = explicitRuntime ? process.argv.slice(4) : process.argv.slice(3);
if (!runtime) throw new Error(`Runtime desktop não configurado para ${process.platform}.`);
if (!['dev', 'build'].includes(mode)) throw new Error('Use: desktop.mjs [electron|tauri|electrobun] dev|build [argumentos]');
let child;
if (runtime === 'tauri') {
    if (process.platform !== 'win32') throw new Error('O host Tauri está configurado para Windows; no Linux, use Electron ou Electrobun.');
    child = spawn('cargo', ['tauri', mode, ...extra], { cwd: resolve(here, '../apps/desktop/bridge/tauri/'), stdio: 'inherit' });
} else if (runtime === 'electrobun') {
    child = spawn(process.execPath, [resolve(here, './desktop-electrobun.mjs'), mode, ...extra], { stdio: 'inherit' });
} else {
    child = spawn(process.execPath, [resolve(here, './desktop-electron.mjs'), mode, ...extra], { stdio: 'inherit' });
}
child.once('error', error => { console.error(error); process.exitCode = 1; });
child.once('close', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
