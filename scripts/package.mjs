import { spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, readdir, readFile, readlink, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const desktop = join(root, 'apps/desktop');
const app = join(desktop, 'app/electrobun');
const release = join(desktop, 'release');
const packaging = join(app, 'packaging');
const mode = process.argv[2] || (process.platform === 'win32' ? 'windows' : 'linux');

if (!['linux', 'windows'].includes(mode)) {
    console.error('Use: package.mjs linux|windows');
    process.exit(1);
}

const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { stdio: 'inherit', ...options });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited (${result.status})`);
};

if (mode === 'linux') {
    run(process.execPath, [join(here, 'desktop.mjs'), 'electron', 'build', ...process.argv.slice(3)], { cwd: root });
    process.exit(0);
}

const findBuildApp = async () => {
    const buildRoot = join(app, 'build');
    if (!existsSync(buildRoot)) throw new Error('Build Electrobun ausente; execute bun scripts/desktop.mjs electrobun build antes.');
    const prefixes = ['stable', 'canary', 'dev'].flatMap(channel => [`${channel}-win-`, `${channel}-windows-`]);
    const entries = (await readdir(buildRoot, { withFileTypes: true })).filter(entry => entry.isDirectory() && prefixes.some(prefix => entry.name.startsWith(prefix)));
    for (const entry of entries) {
        const channelRoot = join(buildRoot, entry.name);
        for (const name of await readdir(channelRoot, { withFileTypes: true })) {
            if (!name.isDirectory()) continue;
            const candidate = join(channelRoot, name.name);
            if (existsSync(join(candidate, 'Resources'))) return candidate;
        }
        if (existsSync(join(channelRoot, 'Resources'))) return channelRoot;
    }
    throw new Error(`Diretório de build Electrobun (windows) não encontrado em ${buildRoot}.`);
};

const extractBundle = async (appDir, stagingDir) => {
    const resources = join(appDir, 'Resources');
    const files = await readdir(resources);
    const archive = files.find(name => name.endsWith('.tar.zst'));
    if (!archive) return appDir;
    const extraction = join(stagingDir, 'extracted');
    await mkdir(extraction, { recursive: true });
    const archivePath = join(resources, archive);
    const direct = spawnSync('tar', ['--zstd', '-xf', archivePath, '-C', extraction], { stdio: 'inherit' });
    if (direct.error || direct.status !== 0) {
        const zlib = await import('node:zlib');
        const tarPath = join(stagingDir, archive.replace(/\.tar\.zst$/, '.tar'));
        await writeFile(tarPath, zlib.zstdDecompressSync(await readFile(archivePath)));
        run('tar', ['-xf', tarPath, '-C', extraction]);
    }
    const entries = (await readdir(extraction, { withFileTypes: true })).filter(entry => entry.isDirectory());
    if (entries.length !== 1) throw new Error('Arquivo Electrobun extraído não contém um diretório raiz único.');
    return join(extraction, entries[0].name);
};

const relativizeSymlinks = async (installRoot, sources) => {
    const resolvedInstall = resolve(installRoot);
    const normalizedSources = sources.filter(Boolean).map(source => resolve(source).replace(/[\\/]+$/, ''));
    const walk = async directory => {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) {
                await walk(path);
                continue;
            }
            if (!entry.isSymbolicLink()) continue;
            const target = await readlink(path);
            const absoluteTarget = target.startsWith('/') || /^[A-Za-z]:[\\/]/.test(target)
                ? resolve(target)
                : resolve(dirname(path), target);
            for (const sourceRoot of normalizedSources) {
                if (absoluteTarget !== sourceRoot && !absoluteTarget.startsWith(`${sourceRoot}/`) && !absoluteTarget.startsWith(`${sourceRoot}\\`)) continue;
                const suffix = absoluteTarget.slice(sourceRoot.length).replace(/^[\\/]+/, '');
                const mapped = join(resolvedInstall, suffix);
                const rel = relative(dirname(path), mapped).replaceAll('\\', '/');
                await unlink(path);
                await symlink(rel, path);
                break;
            }
        }
    };
    await walk(resolvedInstall);
};

const version = JSON.parse(await readFile(join(desktop, 'package.json'), 'utf8')).version;
const stageRoot = join(desktop, '.electrobun-package-windows');
const extractRoot = join(desktop, '.electrobun-extract-windows');
await rm(stageRoot, { recursive: true, force: true });
await rm(extractRoot, { recursive: true, force: true });
await mkdir(stageRoot, { recursive: true });
await mkdir(extractRoot, { recursive: true });
try {
    const appDir = await findBuildApp();
    const bundle = await extractBundle(appDir, extractRoot);
    await cp(bundle, stageRoot, { recursive: true });
    await relativizeSymlinks(stageRoot, [bundle, appDir, dirname(appDir), stageRoot, extractRoot, join(extractRoot, 'extracted')]);
    if (existsSync(join(stageRoot, 'extracted'))) {
        throw new Error('Diretório temporário extracted vazou para o stage do instalador Windows.');
    }
    let launcherRelative = null;
    for (const candidate of ['bin/launcher.exe', 'bin/launcher']) {
        const file = join(stageRoot, candidate);
        if (!existsSync(file)) continue;
        const target = join(stageRoot, dirname(candidate), 'omega-notes.exe');
        await copyFile(file, target);
        launcherRelative = join(dirname(candidate), 'omega-notes.exe').replaceAll('/', '\\');
        break;
    }
    if (!launcherRelative) {
        for (const candidate of ['launcher.exe', 'omega-notes.exe', 'launcher']) {
            const file = join(stageRoot, candidate);
            if (!existsSync(file)) continue;
            const target = join(stageRoot, 'omega-notes.exe');
            if (file !== target) await copyFile(file, target);
            launcherRelative = 'omega-notes.exe';
            break;
        }
    }
    if (!launcherRelative) throw new Error('Launcher Electrobun Windows ausente no bundle.');
    const bundleBin = join(stageRoot, 'Resources/app/bin');
    const backend = join(bundleBin, 'omega-notes-backend.exe');
    if (!existsSync(backend)) {
        const fallback = join(app, '.electrobun-assets/bin/omega-notes-backend.exe');
        if (existsSync(fallback)) {
            await mkdir(bundleBin, { recursive: true });
            await copyFile(fallback, backend);
        }
    }
    if (!existsSync(backend)) throw new Error('Backend Blood Windows ausente no bundle.');
    for (const name of ['VCRUNTIME140.dll']) {
        const target = join(bundleBin, name);
        if (!existsSync(target)) {
            const fallback = join(app, '.electrobun-assets/bin', name);
            if (existsSync(fallback)) {
                await mkdir(bundleBin, { recursive: true });
                await copyFile(fallback, target);
            }
        }
        if (!existsSync(target)) throw new Error(`Runtime Windows ausente no bundle: ${name}`);
    }
    await mkdir(release, { recursive: true });
    const output = join(release, `Omega.Notes_${version}_x64-setup.exe`);
    const makensis = process.env.MAKENSIS || 'makensis';
    run(makensis, [`-DVERSION=${version}`, `-DSTAGE_DIR=${stageRoot}`, `-DOUT_FILE=${output}`, `-DLAUNCHER_REL=${launcherRelative}`, join(packaging, 'installer.nsi')]);
    console.log(`Instalador Windows gerado: ${output}`);
} finally {
    await rm(stageRoot, { recursive: true, force: true });
    await rm(extractRoot, { recursive: true, force: true });
}
