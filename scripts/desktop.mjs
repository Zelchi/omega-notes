import { spawn } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { backendBinary, buildBloodAsync, desktop } from './blood.mjs';

const raw = process.argv.slice(2);
const explicitRuntime = ['electron', 'electrobun'].includes(raw[0]);
const runtime = explicitRuntime
    ? raw[0]
    : process.platform === 'win32'
        ? 'electrobun'
        : process.platform === 'linux'
            ? 'electron'
            : null;
const mode = (explicitRuntime ? raw[1] : raw[0]) || 'dev';
const trailingArgs = explicitRuntime ? raw.slice(2) : raw.slice(1);

if (!runtime) {
    console.error(`Runtime desktop não configurado para ${process.platform}. Use: desktop.mjs electron|electrobun dev|build`);
    process.exit(1);
}
if (!['dev', 'build'].includes(mode)) {
    console.error('Use: desktop.mjs [electron|electrobun] dev|build [--prepare] [argumentos]');
    process.exit(1);
}

const forcePrepare = process.env.OMEGA_PREPARE === '1' || trailingArgs.includes('--prepare');
const extraArgs = trailingArgs.filter(arg => arg !== '--prepare');

const frontend = join(desktop, 'frontend');
const electronApp = join(desktop, 'app/electron');
const electrobunApp = join(desktop, 'app/electrobun');
const electrobunAssets = join(electrobunApp, '.electrobun-assets');
const devkitDir = join(electrobunApp, '.hutch/devkit');
const desktopRequire = createRequire(join(desktop, 'package.json'));
const windowsRuntimeDlls = ['VCRUNTIME140.dll'];

const findWindowsRuntimeDll = (name) => {
    const roots = [
        process.env.OMEGA_VCRUNTIME_DIR,
        join(process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows', 'System32'),
    ].filter(Boolean);
    for (const root of roots) {
        const candidate = join(root, name);
        if (existsSync(candidate)) return candidate;
    }
    return null;
};

const stageWindowsRuntime = async (directory) => {
    if (process.platform !== 'win32') return;
    await mkdir(directory, { recursive: true });
    for (const name of windowsRuntimeDlls) {
        const source = findWindowsRuntimeDll(name);
        if (!source) throw new Error(`Runtime Windows ${name} não encontrado; defina OMEGA_VCRUNTIME_DIR.`);
        await copyFile(source, join(directory, name));
    }
};
const bun = process.env.BUN || (typeof Bun !== 'undefined' ? process.execPath : 'bun');
const tsc = join(dirname(desktopRequire.resolve('typescript/package.json')), 'bin', 'tsc');
const vite = join(dirname(desktopRequire.resolve('vite/package.json')), 'bin', 'vite.js');

const run = (command, args, options = {}) => new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolvePromise() : reject(new Error(`${command} ${args.join(' ')} exited (${code})`)));
});

const ensureDeps = async (dir, probe) => {
    if (!existsSync(join(dir, 'node_modules', probe))) {
        const lock = join(dir, 'bun.lock');
        await run(bun, existsSync(lock) ? ['install', '--frozen-lockfile'] : ['install'], { cwd: dir });
    }
};

const resolveBackendExecutable = async () => {
    const requested = process.env.OMEGA_BACKEND;
    if (requested && existsSync(resolve(requested))) return resolve(requested);
    await buildBloodAsync();
    return backendBinary;
};

const ensureElectron = async () => {
    await ensureDeps(electronApp, 'electron/package.json');
    if (!existsSync(join(electronApp, 'node_modules/electron/dist'))) {
        await run(bun, [join(electronApp, 'node_modules/electron/install.js')], { cwd: electronApp });
    }
};

const buildElectronMain = () => run(bun, ['run', 'build'], { cwd: electronApp });

const runElectron = async () => {
    const [backendPath] = await Promise.all([
        resolveBackendExecutable(),
        ensureElectron(),
    ]);
    const electronRequire = createRequire(join(electronApp, 'package.json'));

    if (mode === 'dev') {
        process.env.VITE_DESKTOP_RUNTIME = 'electron';
        const [{ createServer }] = await Promise.all([
            import(pathToFileURL(desktopRequire.resolve('vite')).href),
            buildElectronMain(),
        ]);
        const server = await createServer({
            root: frontend,
            configFile: join(frontend, 'vite.config.ts'),
            server: { port: 1420, strictPort: false },
        });
        await server.listen();
        const devUrl = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:1420/';
        const electron = electronRequire('electron');
        const electronArgs = process.platform === 'linux' && process.env.OMEGA_ELECTRON_SANDBOX !== '1'
            ? ['--no-sandbox', join(electronApp, 'dist/main.mjs'), ...extraArgs]
            : [join(electronApp, 'dist/main.mjs'), ...extraArgs];
        const child = spawn(electron, electronArgs, {
            cwd: desktop,
            stdio: 'inherit',
            env: {
                ...process.env,
                VITE_DESKTOP_RUNTIME: 'electron',
                OMEGA_DEV_URL: devUrl,
                OMEGA_BACKEND: backendPath,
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
        return;
    }

    const buildEnv = { ...process.env, VITE_DESKTOP_RUNTIME: 'electron' };
    await Promise.all([
        run(process.execPath, [tsc, '--project', join(frontend, 'tsconfig.json'), '--noEmit'], { cwd: desktop, env: buildEnv }),
        run(process.execPath, [tsc, '--project', join(electronApp, 'tsconfig.json'), '--noEmit'], { cwd: desktop, env: buildEnv }),
        run(process.execPath, [vite, 'build', frontend, '--config', join(frontend, 'vite.config.ts')], { cwd: desktop, env: buildEnv }),
        buildElectronMain(),
    ]);
    const builderCli = electronRequire.resolve('electron-builder/cli.js');
    await run(process.execPath, [builderCli, '--config', 'app/electron/electron-builder.yml', '--projectDir', desktop, ...extraArgs], {
        cwd: desktop,
        env: buildEnv,
    });
};

const devkitReady = async () => {
    const marker = join(devkitDir, '.complete');
    if (!existsSync(marker)) return false;
    const lock = join(electrobunApp, 'bun.lock');
    if (!existsSync(lock)) return true;
    const [markerStat, lockStat] = await Promise.all([stat(marker), stat(lock)]);
    return markerStat.mtimeMs >= lockStat.mtimeMs;
};

const prepareDevkit = async () => {
    await ensureDeps(electrobunApp, 'electrobun/package.json');
    if (!forcePrepare && await devkitReady()) return;
    await run(bun, ['x', 'electrobun', 'prepare'], { cwd: electrobunApp });
};

const stageElectrobunAssets = async (backendPath, { allowMissingViews = false } = {}) => {
    const views = join(electrobunAssets, 'views', 'mainview');
    const dist = join(frontend, 'dist');
    await rm(electrobunAssets, { recursive: true, force: true });
    await Promise.all([
        mkdir(join(electrobunAssets, 'bin'), { recursive: true }),
        mkdir(views, { recursive: true }),
        mkdir(join(electrobunAssets, 'icons'), { recursive: true }),
    ]);
    const tasks = [];
    if (existsSync(dist)) {
        tasks.push(cp(dist, views, { recursive: true }));
    } else if (!allowMissingViews) {
        throw new Error(`Build do frontend ausente em ${dist}; execute o build do frontend antes de stageElectrobunAssets().`);
    }
    const backendName = `omega-notes-backend${process.platform === 'win32' ? '.exe' : ''}`;
    const backendDest = join(electrobunAssets, 'bin', backendName);
    tasks.push(copyFile(backendPath, backendDest).then(() => chmod(backendDest, 0o755).catch(() => {})));
    const iconSource = join(desktop, 'app/icons');
    for (const name of await readdir(iconSource)) {
        tasks.push(copyFile(join(iconSource, name), join(electrobunAssets, 'icons', name)));
    }
    await Promise.all(tasks);
    await stageWindowsRuntime(join(electrobunAssets, 'bin'));
};

const runElectrobun = async () => {
    const [backendPath] = await Promise.all([
        resolveBackendExecutable(),
        prepareDevkit(),
    ]);

    if (mode === 'dev') {
        const [{ createServer }] = await Promise.all([
            import(pathToFileURL(desktopRequire.resolve('vite')).href),
            stageElectrobunAssets(backendPath, { allowMissingViews: true }),
        ]);
        await stageWindowsRuntime(dirname(backendPath));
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
            cwd: electrobunApp,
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
        return;
    }

    await Promise.all([
        run(process.execPath, [tsc, '--project', join(frontend, 'tsconfig.json'), '--noEmit'], { cwd: desktop }),
        run(process.execPath, [tsc, '--project', join(electrobunApp, 'tsconfig.json'), '--noEmit'], { cwd: desktop }),
        run(process.execPath, [vite, 'build', frontend, '--config', join(frontend, 'vite.config.ts')], {
            cwd: desktop,
            env: {
                ...process.env,
                VITE_DESKTOP_RUNTIME: 'electrobun',
                OMEGA_ELECTROBUN_DEVKIT: devkitDir,
            },
        }),
    ]);
    await stageElectrobunAssets(backendPath);
    await run(bun, ['x', 'electrobun', 'build', '--env=stable', ...extraArgs], {
        cwd: electrobunApp,
        env: { ...process.env, OMEGA_ELECTROBUN_DEVKIT: devkitDir },
    });
};

try {
    if (runtime === 'electron') await runElectron();
    else await runElectrobun();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
