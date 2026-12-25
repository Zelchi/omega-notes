import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const desktop = join(root, 'apps/desktop');
export const backend = join(desktop, 'backend');
export const backendBinary = join(backend, process.platform === 'win32' ? 'omega-notes-backend.exe' : 'omega-notes-backend');

let cachedBlood;
let fetchedPackages = false;

export function findBlood() {
    if (cachedBlood) return cachedBlood;
    if (process.env.BLOOD) {
        cachedBlood = process.env.BLOOD;
        return cachedBlood;
    }
    const home = homedir();
    const candidates = process.platform === 'win32'
        ? [
            'blood',
            join(home, '.blood', 'bin', 'blood.exe'),
            join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Programs', 'Blood', 'bin', 'blood.exe'),
            join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Programs', 'Blood', 'blood.exe'),
        ]
        : ['blood', join(home, '.blood', 'bin', 'blood')];
    for (const candidate of candidates) {
        if (isAbsolute(candidate) && !existsSync(candidate)) continue;
        const result = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
        if (!result.error && result.status === 0) {
            cachedBlood = candidate;
            return cachedBlood;
        }
    }
    throw new Error('CLI blood não encontrado. Instale/coloque em ~/.blood/bin ou defina BLOOD=/caminho/blood.');
}

export function bloodEnv(extra = {}) {
    const blood = findBlood();
    const dirs = [join(homedir(), '.blood', 'bin')];
    if (isAbsolute(blood)) dirs.unshift(dirname(blood));
    const current = process.env.PATH ?? '';
    return {
        ...process.env,
        ...extra,
        PATH: [...new Set(dirs), current].filter(Boolean).join(delimiter),
    };
}

const spawnAsync = (command, args, options = {}) => new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolvePromise() : reject(new Error(`${command} ${args.join(' ')} exited (${code})`)));
});

export function fetchBloodPackages() {
    if (fetchedPackages) return;
    const blood = findBlood();
    const result = spawnSync(blood, ['pkg', 'fetch'], { cwd: backend, stdio: 'inherit', env: bloodEnv() });
    if (result.error) throw new Error(`Falha ao executar ${blood} pkg fetch: ${result.error.message}`);
    if (result.status !== 0) process.exit(result.status ?? 1);
    fetchedPackages = true;
}

export async function fetchBloodPackagesAsync() {
    if (fetchedPackages) return;
    const blood = findBlood();
    await spawnAsync(blood, ['pkg', 'fetch'], { cwd: backend, env: bloodEnv() });
    fetchedPackages = true;
}

export function buildBlood() {
    fetchBloodPackages();
    const blood = findBlood();
    const result = spawnSync(blood, ['build', '-o', backendBinary], { cwd: backend, stdio: 'inherit', env: bloodEnv() });
    if (result.error) throw new Error(`Falha ao executar ${blood}: ${result.error.message}`);
    if (result.status !== 0) process.exit(result.status ?? 1);
}

export async function buildBloodAsync() {
    await fetchBloodPackagesAsync();
    const blood = findBlood();
    await spawnAsync(blood, ['build', '-o', backendBinary], { cwd: backend, env: bloodEnv() });
}
