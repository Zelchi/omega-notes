import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const desktop = join(root, 'apps/desktop');
export const backend = join(desktop, 'backend');
export const backendBinary = join(backend, process.platform === 'win32' ? 'omega-notes-backend.exe' : 'omega-notes-backend');
export const BLOOD_VERSION = '0.0.23';

let cachedBlood;
let fetchedPackages = false;

const bloodVersion = candidate => {
	if (isAbsolute(candidate) && !existsSync(candidate)) return null;
	const result = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
	if (result.error || result.status !== 0) return null;
	const match = /(\d+)\.(\d+)\.(\d+)/.exec(`${result.stdout ?? ''}\n${result.stderr ?? ''}`);
	return match ? match.slice(1).map(Number) : null;
};
const sameVersion = version => version?.join('.') === BLOOD_VERSION;

function missingBloodError(found) {
	const detail = found ? `Encontrado Blood ${found[1].join('.')} em ${found[0]}, mas o projeto requer ${BLOOD_VERSION}.` : 'CLI blood não encontrado.';
	return new Error(`${detail}\nInstale/ative a versão necessária:\n  ~/.blood/bin/blood toolchain install ${BLOOD_VERSION}\n  ~/.blood/bin/blood toolchain default ${BLOOD_VERSION}\nOu defina BLOOD=/caminho/blood.`);
}

export function findBlood() {
	if (cachedBlood) return cachedBlood;
	const home = homedir();
	const windows = process.platform === 'win32';
	const pinned = join(home, '.blood', 'toolchains', `v${BLOOD_VERSION}`, windows ? 'blood.exe' : 'blood');
	const candidates = [
		...(process.env.BLOOD ? [process.env.BLOOD] : []),
		pinned,
		...(windows
			? [
				join(home, '.blood', 'bin', 'blood.exe'),
				join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Programs', 'Blood', 'bin', 'blood.exe'),
				join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Programs', 'Blood', 'blood.exe'),
				'blood',
			]
			: ['blood', join(home, '.blood', 'bin', 'blood')]),
	];
	let found;
	for (const candidate of candidates) {
		const version = bloodVersion(candidate);
		if (!version) continue;
		found ??= [candidate, version];
		if (sameVersion(version)) {
			cachedBlood = candidate;
			return cachedBlood;
		}
	}
	throw missingBloodError(found);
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
