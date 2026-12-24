import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'apps/desktop/backend-blood');
const binary = join(backend, process.platform === 'win32' ? 'omega-notes-backend.exe' : 'omega-notes-backend');

const build = spawnSync('blood', ['build', '-o', binary], { cwd: backend, stdio: 'inherit' });
if (build.error) {
    console.error(`Falha ao executar blood: ${build.error.message}`);
    process.exit(1);
}
if (build.status !== 0) process.exit(build.status ?? 1);

const run = spawnSync(process.execPath, [join(root, 'scripts/desktop.mjs'), 'electron', 'dev', ...process.argv.slice(2)], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, OMEGA_BACKEND: binary },
});
if (run.error) {
    console.error(run.error);
    process.exit(1);
}
process.exit(run.status ?? 1);
