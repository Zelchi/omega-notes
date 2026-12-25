import { spawn } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { backendBinary, buildBloodAsync, desktop } from './blood.mjs';

const mode = process.argv[2] || 'dev';
if (!['dev', 'build'].includes(mode)) {
    console.error('Use: desktop.mjs dev|build [--prepare] [electrobun arguments]');
    process.exit(1);
}

const rawArgs = process.argv.slice(3);
const forcePrepare = process.env.OMEGA_PREPARE === '1' || rawArgs.includes('--prepare');
const extraArgs = rawArgs.filter(arg => arg !== '--prepare');

const app = join(desktop, 'app/electrobun');
const frontend = join(desktop, 'frontend');
const assets = join(app, '.electrobun-assets');
const devkitDir = join(app, '.hutch/devkit');
const require = createRequire(join(desktop, 'package.json'));
const bun = process.env.BUN || (typeof Bun !== 'undefined' ? process.execPath : 'bun');

const run = (command, args, options = {}) => new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolvePromise() : reject(new Error(`${command} ${args.join(' ')} exited (${code})`)));
});

const ensureBunDependencies = async () => {
    if (!existsSync(join(app, 'node_modules', 'electrobun', 'package.json'))) {
        const lock = join(app, 'bun.lock');
        await run(bun, existsSync(lock) ? ['install', '--frozen-lockfile'] : ['install'], { cwd: app });
    }
};

const devkitReady = async () => {
    const marker = join(devkitDir, '.complete');
    if (!existsSync(marker)) return false;
    const lock = join(app, 'bun.lock');
    if (!existsSync(lock)) return true;
    const [markerStat, lockStat] = await Promise.all([stat(marker), stat(lock)]);
    return markerStat.mtimeMs >= lockStat.mtimeMs;
};

const prepareDevkit = async () => {
    await ensureBunDependencies();
    if (!forcePrepare && await devkitReady()) return;
    await run(bun, ['x', 'electrobun', 'prepare'], { cwd: app });
};

const resolveBackendExecutable = async () => {
    const requested = process.env.OMEGA_BACKEND;
    if (requested && existsSync(resolve(requested))) return resolve(requested);
    await buildBloodAsync();
    return backendBinary;
};

const tsc = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
const vite = join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');

const buildFrontendAndTypecheck = async () => {
    await Promise.all([
        run(process.execPath, [tsc, '--project', join(frontend, 'tsconfig.json'), '--noEmit'], { cwd: desktop }),
        run(process.execPath, [tsc, '--project', join(app, 'tsconfig.json'), '--noEmit'], { cwd: desktop }),
        run(process.execPath, [vite, 'build', frontend, '--config', join(frontend, 'vite.config.ts')], {
            cwd: desktop,
            env: {
                ...process.env,
                VITE_DESKTOP_RUNTIME: 'electrobun',
                OMEGA_ELECTROBUN_DEVKIT: devkitDir,
            },
        }),
    ]);
};

const stageAssets = async (backendPath, { allowMissingViews = false } = {}) => {
    const views = join(assets, 'views', 'mainview');
    const dist = join(frontend, 'dist');
    await rm(assets, { recursive: true, force: true });
    await Promise.all([
        mkdir(join(assets, 'bin'), { recursive: true }),
        mkdir(views, { recursive: true }),
        mkdir(join(assets, 'icons'), { recursive: true }),
    ]);
    const tasks = [];
    if (existsSync(dist)) {
        tasks.push(cp(dist, views, { recursive: true }));
    } else if (!allowMissingViews) {
        throw new Error(`Build do frontend ausente em ${dist}; execute buildFrontendAndTypecheck() antes de stageAssets().`);
    }
    const backendName = `omega-notes-backend${process.platform === 'win32' ? '.exe' : ''}`;
    const backendDest = join(assets, 'bin', backendName);
    tasks.push(copyFile(backendPath, backendDest).then(() => chmod(backendDest, 0o755).catch(() => {})));
    const iconSource = join(desktop, 'app/icons');
    for (const name of await readdir(iconSource)) {
        tasks.push(copyFile(join(iconSource, name), join(assets, 'icons', name)));
    }
    await Promise.all(tasks);
};

try {
    const [backendPath] = await Promise.all([
        resolveBackendExecutable(),
        prepareDevkit(),
    ]);

    if (mode === 'dev') {
        const [{ createServer }] = await Promise.all([
            import(pathToFileURL(require.resolve('vite')).href),
            stageAssets(backendPath, { allowMissingViews: true }),
        ]);
        process.env.VITE_DESKTOP_RUNTIME = 'electrobun';
        process.env.OMEGA_ELECTROBUN_DEVKIT = devkitDir;
        const server = await createServer({
            root: frontend,
            configFile: join(frontend, 'vite.config.ts'),
            server: { port: 1420, strictPort: false },
        });
        await server.listen();
        const devUrl = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:1420/';
        const child = spawn(bun, ['x', 'electrobun', 'dev', ...extraArgs], {
            cwd: app,
            stdio: 'inherit',
            env: {
                ...process.env,
                OMEGA_DEV: '1',
                OMEGA_DEV_URL: devUrl,
                OMEGA_BACKEND: backendPath,
                OMEGA_ELECTROBUN_DEVKIT: devkitDir,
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
        await buildFrontendAndTypecheck();
        await stageAssets(backendPath);
        await run(bun, ['x', 'electrobun', 'build', '--env=stable', ...extraArgs], {
            cwd: app,
            env: { ...process.env, OMEGA_ELECTROBUN_DEVKIT: devkitDir },
        });
    }
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
