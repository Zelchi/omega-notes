import { spawn, spawnSync } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, readdir, readFile, readlink, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const desktop = join(root, 'apps/desktop');
const app = join(desktop, 'app/electrobun');
const release = join(desktop, 'release');
const packaging = join(desktop, 'packaging');
const mode = process.argv[2];
if (!['linux', 'windows'].includes(mode)) {
    console.error('Use: package.mjs linux|windows');
    process.exit(1);
}

const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { stdio: 'inherit', ...options });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited (${result.status})`);
};

const runAsync = (command, args, options = {}) => new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolvePromise() : reject(new Error(`${command} ${args.join(' ')} exited (${code})`)));
});

const findBuildApp = async () => {
    const buildRoot = join(app, 'build');
    if (!existsSync(buildRoot)) throw new Error('Build Electrobun ausente; execute bun scripts/desktop.mjs build antes.');
    const prefixes = mode === 'windows' ? ['stable-windows-', 'canary-windows-', 'dev-windows-'] : ['stable-linux-', 'canary-linux-', 'dev-linux-'];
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
    throw new Error(`Diretório de build Electrobun (${mode}) não encontrado em ${buildRoot}.`);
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

const architecture = () => {
    if (process.arch === 'x64') return { deb: 'amd64', rpm: 'x86_64' };
    if (process.arch === 'arm64') return { deb: 'arm64', rpm: 'aarch64' };
    throw new Error(`Arquitetura não suportada: ${process.arch}`);
};

const copyIcons = async destination => {
    const source = join(desktop, 'app/icons');
    const sizes = [
        ['32x32.png', '32x32'],
        ['64x64.png', '64x64'],
        ['128x128.png', '128x128'],
        ['128x128@2x.png', '256x256'],
        ['icon.png', '512x512'],
    ];
    await Promise.all(sizes.map(async ([file, folder]) => {
        const sourceFile = join(source, file);
        if (!existsSync(sourceFile)) return;
        const targetDir = join(destination, folder, 'apps');
        await mkdir(targetDir, { recursive: true });
        await copyFile(sourceFile, join(targetDir, 'omega-notes.png'));
    }));
};

const packageLinux = async () => {
    const version = JSON.parse(await readFile(join(desktop, 'package.json'), 'utf8')).version;
    const arch = architecture();
    const stageRoot = join(desktop, '.electrobun-package-linux');
    await rm(stageRoot, { recursive: true, force: true });
    await mkdir(stageRoot, { recursive: true });
    try {
        const appDir = await findBuildApp();
        const bundle = await extractBundle(appDir, stageRoot);
        const install = join(stageRoot, 'opt/omega-notes');
        await mkdir(install, { recursive: true });
        await cp(bundle, install, { recursive: true });
        await relativizeSymlinks(install, [bundle, appDir, dirname(appDir), stageRoot, join(stageRoot, 'extracted')]);
        const extractedLauncher = existsSync(join(install, 'bin/launcher')) ? join(install, 'bin/launcher') : join(install, 'launcher');
        if (!existsSync(extractedLauncher)) throw new Error('Launcher Electrobun ausente no bundle Linux.');
        const wrapper = join(install, 'omega-notes');
        const launcherRelative = extractedLauncher.slice(install.length + 1).replaceAll('\\', '/');
        await Promise.all([
            writeFile(wrapper, `#!/bin/sh\nSELF=$(readlink -f "$0" 2>/dev/null || echo "$0")\nDIR=$(CDPATH= cd -- "$(dirname -- "$SELF")" && pwd)\ncd "$DIR/bin" 2>/dev/null || cd "$DIR"\nexec "$DIR/${launcherRelative}" "$@"\n`, { mode: 0o755 }),
            cp(join(packaging, 'linux/com.omegastudy.app.desktop'), join(stageRoot, 'desktop/com.omegastudy.app.desktop'), { recursive: true }),
            copyIcons(join(stageRoot, 'icons/hicolor')),
        ]);
        const backend = join(install, 'Resources/app/bin/omega-notes-backend');
        if (!existsSync(backend)) {
            const fallback = join(desktop, 'backend/omega-notes-backend');
            if (existsSync(fallback)) {
                await mkdir(dirname(backend), { recursive: true });
                await copyFile(fallback, backend);
                await chmod(backend, 0o755).catch(() => {});
            }
        }
        if (!existsSync(backend)) throw new Error('Backend Blood ausente no bundle Linux.');
        await mkdir(release, { recursive: true });
        const template = await readFile(join(packaging, 'linux/nfpm.yaml'), 'utf8');
        const debConfigPath = join(stageRoot, 'nfpm.generated.deb.yaml');
        const rpmConfigPath = join(stageRoot, 'nfpm.generated.rpm.yaml');
        await Promise.all([
            writeFile(debConfigPath, template.replaceAll('${VERSION}', version).replaceAll('${ARCH}', arch.deb).replaceAll('${STAGE_DIR}', stageRoot)),
            writeFile(rpmConfigPath, template.replaceAll('${VERSION}', version).replaceAll('${ARCH}', arch.rpm).replaceAll('${STAGE_DIR}', stageRoot)),
        ]);
        const debPath = join(release, `omega-notes-${version}-${arch.deb}.deb`);
        const rpmPath = join(release, `omega-notes-${version}-${arch.rpm}.rpm`);
        const nfpm = process.env.NFPM || 'nfpm';
        await Promise.all([
            runAsync(nfpm, ['package', '--config', debConfigPath, '--packager', 'deb', '--target', debPath]),
            runAsync(nfpm, ['package', '--config', rpmConfigPath, '--packager', 'rpm', '--target', rpmPath]),
        ]);
        console.log(`Pacotes Linux gerados: ${debPath} e ${rpmPath}`);
    } finally {
        await rm(stageRoot, { recursive: true, force: true });
    }
};

const packageWindows = async () => {
    const version = JSON.parse(await readFile(join(desktop, 'package.json'), 'utf8')).version;
    const stageRoot = join(desktop, '.electrobun-package-windows');
    await rm(stageRoot, { recursive: true, force: true });
    await mkdir(stageRoot, { recursive: true });
    try {
        const appDir = await findBuildApp();
        const bundle = await extractBundle(appDir, stageRoot);
        await cp(bundle, stageRoot, { recursive: true });
        await relativizeSymlinks(stageRoot, [bundle, appDir, dirname(appDir), stageRoot, join(stageRoot, 'extracted')]);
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
        const backend = join(stageRoot, 'Resources/app/bin/omega-notes-backend.exe');
        if (!existsSync(backend)) {
            const fallback = join(app, '.electrobun-assets/bin/omega-notes-backend.exe');
            if (existsSync(fallback)) {
                await mkdir(join(stageRoot, 'Resources/app/bin'), { recursive: true });
                await copyFile(fallback, backend);
            }
        }
        if (!existsSync(backend)) throw new Error('Backend Blood Windows ausente no bundle.');
        await mkdir(release, { recursive: true });
        const output = join(release, `Omega.Notes_${version}_x64-setup.exe`);
        const makensis = process.env.MAKENSIS || 'makensis';
        run(makensis, [`-DVERSION=${version}`, `-DSTAGE_DIR=${stageRoot}`, `-DOUT_FILE=${output}`, `-DLAUNCHER_REL=${launcherRelative}`, join(packaging, 'windows/installer.nsi')]);
        console.log(`Instalador Windows gerado: ${output}`);
    } finally {
        await rm(stageRoot, { recursive: true, force: true });
    }
};

if (mode === 'linux') await packageLinux();
else await packageWindows();
