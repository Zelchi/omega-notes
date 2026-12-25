import { spawn, spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, rm, chmod, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { backendBinary, buildBlood, desktop, root } from './blood.mjs';

const mode = process.argv[2] || 'dev';
if (!['dev', 'build'].includes(mode)) {
    console.error('Use: desktop-electrobun.mjs dev|build [electrobun arguments]');
    process.exit(1);
}

const bridge = join(desktop, 'bridge/electrobun');
const frontend = join(desktop, 'frontend');
const assets = join(bridge, '.electrobun-assets');
const require = createRequire(import.meta.url);
const bun = process.env.BUN || 'bun';

const run = (command, args, options = {}) => new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolvePromise() : reject(new Error(`${command} ${args.join(' ')} exited (${code})`)));
});

const ensureBunDependencies = async () => {
    if (!existsSync(join(bridge, 'node_modules', 'electrobun', 'package.json'))) {
        const lock = join(bridge, 'bun.lock');
        await run(bun, lockExists(lock) ? ['install', '--frozen-lockfile'] : ['install'], { cwd: bridge });
    }
};
const lockExists = path => existsSync(path);

const prepareDevkit = async () => {
    await ensureBunDependencies();
    await run(bun, ['x', 'electrobun', 'prepare'], { cwd: bridge });
};

const resolveBackendExecutable = async () => {
    const requested = process.env.OMEGA_BACKEND;
    if (requested === 'rust') {
        await run('cargo', ['build', '--locked', '--manifest-path', join(desktop, 'backend/Cargo.toml')], { cwd: root });
        return join(desktop, 'backend/target/debug', `omega-notes-backend${process.platform === 'win32' ? '.exe' : ''}`);
    }
    if (requested && existsSync(resolve(requested))) return resolve(requested);
    buildBlood();
    return backendBinary;
};

const buildFrontend = async () => {
    await run(process.execPath, [require.resolve('typescript/bin/tsc'), '--project', join(frontend, 'tsconfig.json'), '--noEmit'], { cwd: desktop });
    const vite = join(require.resolve('vite/package.json'), '..', 'bin', 'vite.js');
    await run(process.execPath, [vite, 'build', frontend, '--config', join(frontend, 'vite.config.ts')], {
        cwd: desktop,
        env: {
            ...process.env,
            VITE_DESKTOP_RUNTIME: 'electrobun',
            OMEGA_ELECTROBUN_DEVKIT: join(bridge, '.hutch/devkit'),
        },
    });
};

const stageAssets = async backendPath => {
    const views = join(assets, 'views', 'mainview');
    await rm(assets, { recursive: true, force: true });
    await mkdir(join(assets, 'bin'), { recursive: true });
    await mkdir(views, { recursive: true });
    await mkdir(join(assets, 'icons'), { recursive: true });
    await cp(join(frontend, 'dist'), views, { recursive: true });
    const backendName = `omega-notes-backend${process.platform === 'win32' ? '.exe' : ''}`;
    await copyFile(backendPath, join(assets, 'bin', backendName));
    await chmod(join(assets, 'bin', backendName), 0o755).catch(() => {});
    const iconSource = join(desktop, 'bridge/electron/icons');
    for (const name of await readdir(iconSource)) {
        await copyFile(join(iconSource, name), join(assets, 'icons', name));
    }
};

try {
    const backendPath = await resolveBackendExecutable();
    await prepareDevkit();
    await stageAssets(backendPath);

    if (mode === 'dev') {
        const server = await createServer({
            root: frontend,
            configFile: join(frontend, 'vite.config.ts'),
            server: { port: 1420, strictPort: false },
        });
        await server.listen();
        const devUrl = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:1420/';
        const child = spawn(bun, ['x', 'electrobun', 'dev', ...process.argv.slice(3)], {
            cwd: bridge,
            stdio: 'inherit',
            env: {
                ...process.env,
                OMEGA_DEV: '1',
                OMEGA_DEV_URL: devUrl,
                OMEGA_BACKEND: backendPath,
                OMEGA_ELECTROBUN_DEVKIT: join(bridge, '.hutch/devkit'),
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
        await buildFrontend();
        await run(process.execPath, [require.resolve('typescript/bin/tsc'), '--project', join(bridge, 'tsconfig.json'), '--noEmit'], { cwd: root });
        await stageAssets(backendPath);
        await run(bun, ['x', 'electrobun', 'build', '--env=stable', ...process.argv.slice(3)], {
            cwd: bridge,
            env: { ...process.env, OMEGA_ELECTROBUN_DEVKIT: join(bridge, '.hutch/devkit') },
        });
    }
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
