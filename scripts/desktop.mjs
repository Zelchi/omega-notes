import { spawn } from 'node:child_process';
import { chmod, copyFile, link, mkdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { backendBinary, buildBloodAsync, desktop } from './blood.mjs';

const raw = process.argv.slice(2);
const mode = raw[0] || 'dev';
const extraArgs = raw.slice(1);

if (!['dev', 'build'].includes(mode)) {
    console.error('Use: desktop.mjs dev|build [argumentos do Electron/electron-builder]');
    process.exit(1);
}

const frontend = join(desktop, 'frontend');
const electronApp = join(desktop, 'app/electron');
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
    if (requested) {
        const resolved = resolve(requested);
        if (!existsSync(resolved)) throw new Error(`OMEGA_BACKEND não encontrado: ${resolved}`);
        return resolved;
    }
    await buildBloodAsync();
    return backendBinary;
};

const ensureBackendInPlace = async (backendPath) => {
    const destination = backendBinary;
    if (resolve(backendPath) !== resolve(destination)) {
        await copyFile(backendPath, destination);
        await chmod(destination, 0o755).catch(() => {});
    }
    await stageWindowsRuntime(dirname(destination));
};

const ensureElectron = async () => {
    await ensureDeps(electronApp, 'electron/package.json');
    if (!existsSync(join(electronApp, 'node_modules/electron/dist'))) {
        await run(bun, [join(electronApp, 'node_modules/electron/install.js')], { cwd: electronApp });
    }
};

const buildElectronMain = () => run(bun, ['run', 'build'], { cwd: electronApp });

const ensureElectronClientExecutable = async (electronBinary) => {
    const target = join(dirname(electronBinary), process.platform === 'win32' ? 'omega-client.exe' : 'omega-client');
    const sourceStat = await stat(electronBinary);
    const existing = await stat(target).catch(() => undefined);
    if (existing && existing.size === sourceStat.size && existing.mtimeMs === sourceStat.mtimeMs) return target;
    await rm(target, { force: true });
    try {
        await link(electronBinary, target);
    } catch {
        await copyFile(electronBinary, target);
        if (process.platform !== 'win32') await chmod(target, 0o755).catch(() => {});
    }
    return target;
};

const runElectron = async () => {
    const [backendPath] = await Promise.all([
        resolveBackendExecutable(),
        ensureElectron(),
    ]);
    const electronRequire = createRequire(join(electronApp, 'package.json'));

    if (mode === 'dev') {
        const [{ createServer }] = await Promise.all([
            import(pathToFileURL(desktopRequire.resolve('vite')).href),
            buildElectronMain(),
        ]);
        if (resolve(backendPath) === resolve(backendBinary)) {
            await stageWindowsRuntime(dirname(backendBinary));
        }
        const server = await createServer({
            root: frontend,
            configFile: join(frontend, 'vite.config.ts'),
            server: { port: 1420, strictPort: false },
        });
        await server.listen();
        const devUrl = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:1420/';
        const electron = await ensureElectronClientExecutable(electronRequire('electron'));
        const electronArgs = process.platform === 'linux' && process.env.OMEGA_ELECTRON_SANDBOX !== '1'
            ? ['--no-sandbox', join(electronApp, 'dist/main.mjs'), ...extraArgs]
            : [join(electronApp, 'dist/main.mjs'), ...extraArgs];
        const child = spawn(electron, electronArgs, {
            cwd: desktop,
            stdio: 'inherit',
            env: {
                ...process.env,
                OMEGA_DEV: '1',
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

    await ensureBackendInPlace(backendPath);
    const buildEnv = { ...process.env };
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

try {
    await runElectron();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
