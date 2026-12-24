import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { desktop } from './blood.mjs';

const require = createRequire(import.meta.url);
const run = (args) => {
    const result = spawnSync(process.execPath, args, { cwd: desktop, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
};

run([require.resolve('typescript/bin/tsc'), '--project', 'frontend/tsconfig.json', '--noEmit']);
const vite = join(require.resolve('vite/package.json'), '..', 'bin', 'vite.js');
run([vite, 'build', 'frontend', '--config', join(desktop, 'frontend', 'vite.config.ts')]);
