import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createServer } from 'vite';
import { backendBinary, buildBlood, desktop } from './blood.mjs';

const mode = process.argv[2] || 'dev';
if (!['dev', 'build'].includes(mode)) {
    console.error('Use: desktop-electron.mjs dev|build [electron-builder arguments]');
    process.exit(1);
}

process.env.VITE_DESKTOP_RUNTIME = 'electron';
const frontend = join(desktop, 'frontend');
const require = createRequire(import.meta.url);

const run = (command, args, options = {}) => new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: desktop, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`${command} exited (${code})`)));
});

try {
    buildBlood();

    if (mode === 'dev') {
        const server = await createServer({
            root: frontend,
            configFile: join(frontend, 'vite.config.ts'),
            server: { port: 1420, strictPort: false },
        });
        await server.listen();
        const devUrl = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:1420/';
        const electron = require('electron');
        const electronArgs = process.platform === 'linux' && process.env.OMEGA_ELECTRON_SANDBOX !== '1'
            ? ['--no-sandbox', '.']
            : ['.'];
        const child = spawn(electron, electronArgs, {
            cwd: desktop,
            stdio: 'inherit',
            detached: process.platform === 'linux',
            env: {
                ...process.env,
                OMEGA_DEV_URL: devUrl,
                OMEGA_BACKEND: backendBinary,
            },
        });
        const stop = () => child.kill('SIGTERM');
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
        const code = await new Promise((resolveCode, reject) => {
            child.once('error', reject);
            child.once('close', resolveCode);
        });
        await server.close();
        process.exitCode = code ?? 1;
    } else {
        await run(process.execPath, [require.resolve('typescript/bin/tsc'), '--project', 'frontend/tsconfig.json', '--noEmit']);
        const vite = join(require.resolve('vite/package.json'), '..', 'bin', 'vite.js');
        await run(process.execPath, [vite, 'build', frontend, '--config', join(frontend, 'vite.config.ts')]);
        await run(process.execPath, [require.resolve('electron-builder/cli.js'), '--config', 'bridge/electron/electron-builder.yml', ...process.argv.slice(3)]);
    }
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
