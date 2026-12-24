import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const desktop = join(root, 'apps/desktop');
export const backendBlood = join(desktop, 'backend-blood');
export const backendBinary = join(backendBlood, process.platform === 'win32' ? 'omega-notes-backend.exe' : 'omega-notes-backend');

export function findBlood() {
    if (process.env.BLOOD) return process.env.BLOOD;
    const candidates = ['blood', join(homedir(), '.blood', 'bin', 'blood')];
    for (const candidate of candidates) {
        const result = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
        if (!result.error && result.status === 0) return candidate;
    }
    throw new Error('CLI blood não encontrado. Instale/coloque em ~/.blood/bin ou defina BLOOD=/caminho/blood.');
}

export function fetchBloodPackages() {
    const blood = findBlood();
    const result = spawnSync(blood, ['pkg', 'fetch'], { cwd: backendBlood, stdio: 'inherit' });
    if (result.error) throw new Error(`Falha ao executar ${blood} pkg fetch: ${result.error.message}`);
    if (result.status !== 0) process.exit(result.status ?? 1);
}

export function buildBlood() {
    fetchBloodPackages();
    const blood = findBlood();
    const result = spawnSync(blood, ['build', '-o', backendBinary], { cwd: backendBlood, stdio: 'inherit' });
    if (result.error) throw new Error(`Falha ao executar ${blood}: ${result.error.message}`);
    if (result.status !== 0) process.exit(result.status ?? 1);
}
