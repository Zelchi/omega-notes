import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from '../support/bun-test.mjs';
import { normalizeWindowsUpdaterAsset } from '../../../../../scripts/release-assets.mjs';

const removedDesktopRuntime = new RegExp('electro' + 'bun', 'i');

test('normalizes and renames the Windows updater package and signature to their published names', async t => {
	const directory = await mkdtemp(join(tmpdir(), 'omega-release-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	const source = join(directory, 'Ômega Notes_0.5.7_x64-setup.exe');
	await writeFile(source, 'package');
	await writeFile(`${source}.sig`, 'signature');

	const normalized = await normalizeWindowsUpdaterAsset(source);
	assert.equal(basename(normalized), 'Omega.Notes_0.5.7_x64-setup.exe');
	assert.equal(await readFile(normalized, 'utf8'), 'package');
	assert.equal(await readFile(`${normalized}.sig`, 'utf8'), 'signature');
});

test('release signing builds a Windows manifest from the EXE and its own signature without a ZIP', async t => {
	const directory = await mkdtemp(join(tmpdir(), 'omega-release-manifest-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	const desktop = join(directory, 'apps/desktop');
	const scripts = join(directory, 'scripts');
	const assets = join(directory, 'release-assets');
	for (const path of [scripts, assets, join(desktop, 'app'), join(desktop, 'backend/src/updates')]) await mkdir(path, { recursive: true });
	for (const name of ['release.mjs', 'release-assets.mjs']) {
		await copyFile(new URL('../../../../../scripts/' + name, import.meta.url), join(scripts, name));
	}
	await writeFile(join(desktop, 'package.json'), JSON.stringify({ version: '0.5.7' }));
	await writeFile(join(desktop, 'backend/package.blood'), 'Package {\n    version: "0.5.7"\n}\n');
	await writeFile(join(desktop, 'backend/src/updates/config.blood'), 'old\n');
	await writeFile(join(desktop, 'app/key.txt'), 'fixture-public-key');
	await writeFile(join(directory, 'changelog.md'), '## v0.5.7\n\nFixture release.\n');
	for (const name of ['omega.deb', 'omega.rpm', 'Ômega Notes_0.5.7_x64-setup.exe']) await writeFile(join(assets, name), name);

	const shim = join(directory, 'mock-signers.mjs');
	await writeFile(shim, `
import { mock } from 'bun:test';
import childProcess from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const spawnSync = (command, args, options = {}) => {
  if (command === 'minisign') {
    const fileIndex = args.indexOf('-m');
    const sigIndex = args.indexOf('-x');
    if (fileIndex < 0 || sigIndex < 0 || options.input !== 'fixture-password\\n') {
      throw Error('Unexpected minisign arguments: ' + JSON.stringify({ args, input: options.input }));
    }
    const file = args[fileIndex + 1];
    const sig = args[sigIndex + 1];
    writeFileSync(sig, 'minisign-box:' + readFileSync(file, 'utf8'));
    return { status: 0, stdout: '', stderr: '' };
  }
  if (command.endsWith('omega-core') && args[0] === '--verify-update') {
    if (process.env.FAIL_WINDOWS_VERIFY === '1' && args[1].endsWith('.exe')) return { status: 1 };
    const box = Buffer.from(readFileSync(args[2], 'utf8'), 'base64').toString('utf8');
    return { status: box === 'minisign-box:' + readFileSync(args[1], 'utf8') ? 0 : 1 };
  }
  throw Error('Unexpected fixture command: ' + command);
};
mock.module('node:child_process', () => ({ ...childProcess, default: { ...childProcess, spawnSync }, spawnSync }));
`);
	const shimUrl = pathToFileURL(shim).href;
	const env = {
		GITHUB_REPOSITORY: 'example/omega-notes',
		RELEASE_TAG: 'v0.5.7',
		UPDATER_PRIVATE_KEY: Buffer.from('fixture-private-key').toString('base64'),
		UPDATER_PRIVATE_PASSWORD: 'fixture-password',
	};
	const result = spawnSync(process.execPath, ['--import', shimUrl, join(scripts, 'release.mjs'), 'sign', `${assets}/`], { cwd: directory, env, encoding: 'utf8' });
	assert.equal(result.status, 0, result.stderr);
	const manifest = JSON.parse(await readFile(join(assets, 'native-latest.json'), 'utf8'));
	assert.equal(manifest.platforms['windows-x86_64'].url, 'https://github.com/example/omega-notes/releases/download/v0.5.7/Omega.Notes_0.5.7_x64-setup.exe');
	assert.equal(manifest.platforms['windows-x86_64'].signature, (await readFile(join(assets, 'Omega.Notes_0.5.7_x64-setup.exe.sig'), 'utf8')).trim());
	assert.equal(manifest.packages['linux-x86_64'].deb.signature, Buffer.from('minisign-box:omega.deb', 'utf8').toString('base64'));
	assert.equal(manifest.packages['linux-x86_64'].rpm.signature, Buffer.from('minisign-box:omega.rpm', 'utf8').toString('base64'));
	const rejected = spawnSync(process.execPath, ['--import', shimUrl, join(scripts, 'release.mjs'), 'sign', assets], {
		cwd: directory,
		env: { ...env, FAIL_WINDOWS_VERIFY: '1' },
		encoding: 'utf8',
	});
	assert.notEqual(rejected.status, 0);
	assert.match(rejected.stderr, /A assinatura de .*\.exe/);
});

test('release prepare synchronizes Blood updater config and version', async t => {
	const directory = await mkdtemp(join(tmpdir(), 'omega-release-prepare-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	const desktop = join(directory, 'apps/desktop');
	const scripts = join(directory, 'scripts');
	for (const path of [scripts, join(desktop, 'app'), join(desktop, 'backend/src/updates')]) await mkdir(path, { recursive: true });
	for (const name of ['release.mjs', 'release-assets.mjs']) await copyFile(new URL('../../../../../scripts/' + name, import.meta.url), join(scripts, name));
	await writeFile(join(desktop, 'package.json'), JSON.stringify({ version: '0.9.0' }));
	await writeFile(join(desktop, 'backend/package.blood'), 'Package {\n    version: "0.8.15"\n}\n');
	await writeFile(join(desktop, 'backend/src/updates/config.blood'), 'old\n');
	await writeFile(join(desktop, 'app/key.txt'), 'fixture-public-key\n');
	const result = spawnSync(process.execPath, [join(scripts, 'release.mjs'), 'prepare'], {
		cwd: directory,
		env: { GITHUB_REPOSITORY: 'example/omega-notes', RELEASE_TAG: 'v0.9.0' },
		encoding: 'utf8',
	});
	assert.equal(result.status, 0, result.stderr);
	assert.match(await readFile(join(desktop, 'backend/package.blood'), 'utf8'), /version: "0\.9\.0"/);
	const blood = await readFile(join(desktop, 'backend/src/updates/config.blood'), 'utf8');
	assert.match(blood, /fixture-public-key/);
	assert.match(blood, /"0\.9\.0"/);
	assert.match(blood, /native-latest\.json/);
});

test('packaging preserves upgrade compatibility for Electron Linux and Windows', async () => {
	const builder = await readFile(new URL('../../../app/electron/electron-builder.yml', import.meta.url), 'utf8');
	const nsis = await readFile(new URL('../../../app/electron/nsis/installer.nsh', import.meta.url), 'utf8');
	const packageScript = await readFile(new URL('../../../../../scripts/package.mjs', import.meta.url), 'utf8');
	const desktopScript = await readFile(new URL('../../../../../scripts/desktop.mjs', import.meta.url), 'utf8');
	assert.match(builder, /packageName: omega-notes/);
	assert.match(builder, /executableName: omega-client/);
	assert.doesNotMatch(builder, /executableName: omega-notes/);
	assert.match(builder, /desktopName: com\.omegastudy\.app\.desktop/);
	assert.match(builder, /main: app\/electron\/dist\/main\.mjs/);
	assert.match(builder, /from: backend/);
	assert.match(builder, /omega-core/);
	assert.doesNotMatch(builder, /omega-notes-backend/);
	assert.match(builder, /VCRUNTIME140\.dll/);
	assert.match(builder, /pkexec/);
	assert.match(builder, /win:\n[\s\S]*?target:\n\s*- nsis/);
	assert.match(builder, /artifactName: Omega\.Notes_\$\{version\}_\$\{arch\}-setup\.\$\{ext\}/);
	assert.match(builder, /include: app\/electron\/nsis\/installer\.nsh/);
	assert.match(builder, /uninstallDisplayName: Ômega Notes/);
	for (const marker of [
		'INSTALL_REGISTRY_KEY', 'UNINSTALL_REGISTRY_KEY', 'customInit', 'customInstall', 'customUnInstall',
		'OmegaResolveLegacyInstall', 'OmegaCleanupLegacyFiles', 'OmegaIsValidInstallDir',
		'Ômega Notes.exe', 'bin', 'Resources\\app', 'WebView2Loader.dll',
	]) {
		assert.ok(nsis.includes(marker), `NSIS include missing ${marker}`);
	}
	assert.match(packageScript, /desktop\.mjs/);
	assert.match(packageScript, /--win/);
	assert.match(packageScript, /--linux/);
	assert.match(desktopScript, /electron-builder\/cli\.js/);
	assert.match(desktopScript, /ensureElectronClientExecutable/);
	assert.match(desktopScript, /omega-client/);
	assert.match(desktopScript, /VCRUNTIME140\.dll/);
	assert.match(desktopScript, /OMEGA_BACKEND/);
	assert.doesNotMatch([packageScript, desktopScript].join('\n'), removedDesktopRuntime);
});

test('release CI publishes installers and native-latest.json using Electron on Linux and Windows with Blood backend', async () => {
	const workflow = await readFile(new URL('../../../../../.github/workflows/release.yml', import.meta.url), 'utf8');
	const quality = await readFile(new URL('../../../../../.github/workflows/quality.yml', import.meta.url), 'utf8');
	const homepage = await readFile(new URL('../../../../web/src/pages/index.astro', import.meta.url), 'utf8');
	assert.match(workflow, /scripts\/desktop\.mjs build/);
	assert.match(workflow, /OMEGA_VERIFY_BACKEND:.*backend\/omega-core/);
	assert.match(workflow, /minisign-0\.12-linux\.tar\.gz/);
	assert.match(workflow, /sha256sum -c/);
	assert.match(workflow, /UPDATER_PRIVATE_KEY: \$\{\{ secrets\.UPDATER_PRIVATE_KEY \}\}/);
	assert.match(workflow, /UPDATER_PRIVATE_PASSWORD: \$\{\{ secrets\.UPDATER_PRIVATE_PASSWORD \}\}/);
	assert.doesNotMatch(workflow, /cargo-packager|rust-toolchain|cargo install|cargo packager/);
	assert.match(workflow, /Omega\.Notes_\*_x64-setup\.exe/);
	assert.doesNotMatch(quality, /scripts\/desktop\.mjs build/);
	assert.match(quality, /scripts\/test-backend\.mjs/);
	assert.match(quality, /bun test test\//);
	assert.doesNotMatch(workflow, removedDesktopRuntime);
	assert.doesNotMatch(quality, removedDesktopRuntime);
	assert.doesNotMatch(workflow, /\.nsis\.zip/);
	assert.doesNotMatch(workflow, /omega-notes-(?:windows|ubuntu|fedora)-x64/);
	assert.doesNotMatch(workflow, /release-assets\/\*\.sig/);
	assert.match(workflow, /gh release upload "\$RELEASE_TAG" --repo "\$GITHUB_REPOSITORY" --clobber release-assets\/\*\.deb release-assets\/\*\.rpm release-assets\/\*\.exe release-assets\/native-latest\.json/);
	assert.match(quality, /blood-linux:/);
	assert.match(quality, /blood-windows:/);
	assert.doesNotMatch(quality, /bridge\/tauri|backend\/Cargo\.toml/);
	const desktopPkg = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8'));
	const releaseVersion = desktopPkg.version;
	for (const asset of [
		`Omega.Notes_${releaseVersion}_x64-setup.exe`,
		`omega-notes-${releaseVersion}-amd64.deb`,
		`omega-notes-${releaseVersion}-x86_64.rpm`,
	]) {
		assert.ok(homepage.includes(`/releases/download/v${releaseVersion}/${asset}`), `Homepage download link missing ${asset}`);
	}
});
