import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const mode = process.argv[2] || (process.platform === 'win32' ? 'windows' : 'linux');

if (!['linux', 'windows'].includes(mode)) {
    console.error('Use: package.mjs linux|windows');
    process.exit(1);
}

const platformFlag = mode === 'windows' ? '--win' : '--linux';
const result = spawnSync(process.execPath, [join(here, 'desktop.mjs'), 'build', platformFlag, ...process.argv.slice(3)], {
    cwd: root,
    stdio: 'inherit',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
