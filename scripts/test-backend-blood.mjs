import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { backendBlood, buildBlood, fetchBloodPackages, findBlood, root } from './blood.mjs';

if (process.platform === 'win32') {
    const result = spawnSync('cargo', ['test', '--locked', '--manifest-path', 'apps/desktop/backend/Cargo.toml'], { cwd: root, stdio: 'inherit' });
    process.exit(result.status ?? 1);
}
const blood = findBlood();
fetchBloodPackages();
const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { cwd: backendBlood, stdio: 'inherit', env: { ...process.env, PATH: `${join(process.env.HOME ?? '', '.blood', 'bin')}:${process.env.PATH ?? ''}` }, ...options });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
};

run(blood, ['check']);
run(blood, ['test']);
buildBlood();
for (const script of ['ai_codex_smoke.py', 'mcp_smoke.py', 'cli_smoke.py', 'opencode_smoke.py', 'async_smoke.py', 'media_concurrency_smoke.py', 'stress_smoke.py', 'radio_registry_smoke.py', 'parity.py']) {
    run('python3', [join('scripts', script)]);
}
