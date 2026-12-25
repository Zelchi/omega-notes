import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { backend, bloodEnv, buildBlood, fetchBloodPackages, findBlood } from './blood.mjs';

const blood = findBlood();
const env = bloodEnv();
fetchBloodPackages();

const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { cwd: backend, stdio: 'inherit', env, ...options });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
};

const runSmoke = script => new Promise((resolvePromise, reject) => {
    const child = spawn('python3', [join('test', 'smoke', script)], { cwd: backend, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', error => reject({ script, error, stdout, stderr }));
    child.once('close', code => {
        if (code === 0) resolvePromise({ script, stdout, stderr });
        else reject({ script, code, stdout, stderr });
    });
});

run(blood, ['check']);
run(blood, ['lint']);
run(blood, ['test']);
buildBlood();

if (process.platform !== 'win32') {
    const smokes = [
        'ai_codex_smoke.py',
        'mcp_smoke.py',
        'cli_smoke.py',
        'opencode_smoke.py',
        'async_smoke.py',
        'media_concurrency_smoke.py',
        'stress_smoke.py',
        'radio_registry_smoke.py',
    ];
    const results = await Promise.allSettled(smokes.map(runSmoke));
    let failed = false;
    for (const outcome of results) {
        if (outcome.status === 'fulfilled') {
            if (outcome.value.stdout) process.stdout.write(outcome.value.stdout);
            if (outcome.value.stderr) process.stderr.write(outcome.value.stderr);
        } else {
            failed = true;
            const { script, code, error, stdout, stderr } = outcome.reason;
            console.error(`\n[FAIL] ${script}${code !== undefined ? ` (exit ${code})` : ''}`);
            if (error) console.error(error);
            if (stdout) process.stdout.write(stdout);
            if (stderr) process.stderr.write(stderr);
        }
    }
    if (failed) process.exit(1);
}
