import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { normalizeWindowsUpdaterAsset } from '../../../../scripts/desktop-release-assets.mjs';

test('Electron package excludes the updater source embedded by the backend', async () => {
	const builder = await readFile(new URL('../../bridge/electron/electron-builder.yml', import.meta.url), 'utf8');
	const backend = await readFile(new URL('../../backend/src/updates.rs', import.meta.url), 'utf8');
	assert.match(builder, /^\s*-\s*"!bridge\/electron\/updater\.json"\s*$/m);
	assert.match(backend, /include_str!\("..\/..\/bridge\/electron\/updater\.json"\)/);
});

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
	for (const path of [scripts, assets, join(desktop, 'backend'), join(desktop, 'bridge/tauri'), join(desktop, 'bridge/electron'), join(desktop, 'bridge/electrobun'), join(desktop, 'backend-blood/src')]) await mkdir(path, { recursive: true });
	for (const name of ['desktop-release.mjs', 'desktop-release-assets.mjs']) {
		await copyFile(new URL('../../../../scripts/' + name, import.meta.url), join(scripts, name));
	}
	await writeFile(join(desktop, 'package.json'), JSON.stringify({ version: '0.5.7' }));
	for (const path of ['backend/Cargo.toml', 'bridge/tauri/Cargo.toml']) await writeFile(join(desktop, path), 'version = "0.5.7"\n');
	await writeFile(join(desktop, 'bridge/tauri/tauri.conf.json'), JSON.stringify({ version: '0.5.7', plugins: { updater: { pubkey: '', endpoints: [] } } }));
	await writeFile(join(desktop, 'bridge/electrobun/electrobun.config.ts'), 'export default { app: { version: "0.5.7" } };\n');
	await writeFile(join(desktop, 'backend-blood/package.blood'), 'Package {\n    version: "0.5.7"\n}\n');
	await writeFile(join(desktop, 'backend-blood/src/updater_config.blood'), 'old\n');
	await writeFile(join(desktop, 'bridge/key.txt'), 'fixture-public-key');
	await writeFile(join(directory, 'changelog.md'), '## v0.5.7\n\nFixture release.\n');
	for (const name of ['omega.deb', 'omega.rpm', 'Ômega Notes_0.5.7_x64-setup.exe']) await writeFile(join(assets, name), name);

	const shim = join(directory, 'mock-signers.mjs');
	await writeFile(shim, `
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
childProcess.spawnSync = (command, args) => {
  if (command === 'cargo' && args.slice(0, 3).join(' ') === 'packager signer sign') {
    writeFileSync(args[3] + '.sig', readFileSync(args[3], 'utf8') + ' signature');
    return { status: 0 };
  }
  if (command.endsWith('omega-notes-backend') && args[0] === '--verify-update') {
    if (process.env.FAIL_WINDOWS_VERIFY === '1' && args[1].endsWith('.exe')) return { status: 1 };
    return { status: readFileSync(args[2], 'utf8') === readFileSync(args[1], 'utf8') + ' signature' ? 0 : 1 };
  }
  throw Error('Unexpected fixture command');
};
syncBuiltinESMExports();
`);
	const shimUrl = pathToFileURL(shim).href;
	const result = spawnSync(process.execPath, ['--import', shimUrl, join(scripts, 'desktop-release.mjs'), 'sign', assets], {
		cwd: directory,
		env: { GITHUB_REPOSITORY: 'example/omega-notes', RELEASE_TAG: 'v0.5.7', CARGO_PACKAGER_SIGN_PRIVATE_KEY: 'fixture-private-key' },
		encoding: 'utf8',
	});
	assert.equal(result.status, 0, result.stderr);
	const manifest = JSON.parse(await readFile(join(assets, 'native-latest.json'), 'utf8'));
	assert.equal(manifest.platforms['windows-x86_64'].url, 'https://github.com/example/omega-notes/releases/download/v0.5.7/Omega.Notes_0.5.7_x64-setup.exe');
	assert.equal(manifest.platforms['windows-x86_64'].signature, (await readFile(join(assets, 'Omega.Notes_0.5.7_x64-setup.exe.sig'), 'utf8')).trim());
	assert.equal(manifest.packages['linux-x86_64'].deb.signature, 'omega.deb signature');
	assert.equal(manifest.packages['linux-x86_64'].rpm.signature, 'omega.rpm signature');
	const rejected = spawnSync(process.execPath, ['--import', shimUrl, join(scripts, 'desktop-release.mjs'), 'sign', assets], {
		cwd: directory,
		env: { GITHUB_REPOSITORY: 'example/omega-notes', RELEASE_TAG: 'v0.5.7', CARGO_PACKAGER_SIGN_PRIVATE_KEY: 'fixture-private-key', FAIL_WINDOWS_VERIFY: '1' },
		encoding: 'utf8',
	});
	assert.notEqual(rejected.status, 0);
	assert.match(rejected.stderr, /A assinatura de .*\.exe/);
});

test('release prepare synchronizes Electron, Tauri, Electrobun and Blood updater configs', async t => {
	const directory = await mkdtemp(join(tmpdir(), 'omega-release-prepare-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	const desktop = join(directory, 'apps/desktop');
	const scripts = join(directory, 'scripts');
	for (const path of [scripts, join(desktop, 'backend'), join(desktop, 'bridge/tauri'), join(desktop, 'bridge/electron'), join(desktop, 'bridge/electrobun'), join(desktop, 'backend-blood/src')]) await mkdir(path, { recursive: true });
	for (const name of ['desktop-release.mjs', 'desktop-release-assets.mjs']) await copyFile(new URL('../../../../scripts/' + name, import.meta.url), join(scripts, name));
	await writeFile(join(desktop, 'package.json'), JSON.stringify({ version: '0.9.0' }));
	await writeFile(join(desktop, 'backend/Cargo.toml'), 'version = "0.9.0"\n');
	await writeFile(join(desktop, 'bridge/tauri/Cargo.toml'), 'version = "0.9.0"\n');
	await writeFile(join(desktop, 'bridge/tauri/tauri.conf.json'), JSON.stringify({ version: '0.9.0', plugins: { updater: { pubkey: '', endpoints: [] } } }));
	await writeFile(join(desktop, 'bridge/electrobun/electrobun.config.ts'), 'export default { app: { version: "0.8.15" } };\n');
	await writeFile(join(desktop, 'backend-blood/package.blood'), 'Package {\n    version: "0.9.0"\n}\n');
	await writeFile(join(desktop, 'backend-blood/src/updater_config.blood'), 'old\n');
	await writeFile(join(desktop, 'bridge/key.txt'), 'fixture-public-key\n');
	const result = spawnSync(process.execPath, [join(scripts, 'desktop-release.mjs'), 'prepare'], {
		cwd: directory,
		env: { GITHUB_REPOSITORY: 'example/omega-notes', RELEASE_TAG: 'v0.9.0' },
		encoding: 'utf8',
	});
	assert.equal(result.status, 0, result.stderr);
	const endpoint = 'https://github.com/example/omega-notes/releases/latest/download/native-latest.json';
	assert.deepEqual(JSON.parse(await readFile(join(desktop, 'bridge/electron/updater.json'), 'utf8')), { endpoint, pubkey: 'fixture-public-key' });
	const tauri = JSON.parse(await readFile(join(desktop, 'bridge/tauri/tauri.conf.json'), 'utf8'));
	assert.equal(tauri.plugins.updater.pubkey, 'fixture-public-key');
	assert.deepEqual(tauri.plugins.updater.endpoints, [endpoint]);
	assert.match(await readFile(join(desktop, 'bridge/electrobun/electrobun.config.ts'), 'utf8'), /version: "0.9.0"/);
	const blood = await readFile(join(desktop, 'backend-blood/src/updater_config.blood'), 'utf8');
	assert.match(blood, /fixture-public-key/);
	assert.match(blood, /"0.9.0"/);
	assert.match(blood, /native-latest\.json/);
});

test('declarative packaging preserves upgrade compatibility on Linux and Windows', async () => {
	const nfpm = await readFile(new URL('../../packaging/linux/nfpm.yaml', import.meta.url), 'utf8');
	const desktop = await readFile(new URL('../../packaging/linux/com.omegastudy.app.desktop', import.meta.url), 'utf8');
	const nsis = await readFile(new URL('../../packaging/windows/installer.nsi', import.meta.url), 'utf8');
	assert.match(nfpm, /^name: omega-notes$/m);
	assert.match(nfpm, /dst: \/opt\/omega-notes/);
	assert.match(nfpm, /dst: \/usr\/bin\/omega-notes/);
	assert.match(nfpm, /dst: \/opt\/Ômega Notes\/omega-notes/);
	assert.match(nfpm, /libcurl4/);
	assert.match(nfpm, /pkexec/);
	const packageScript = await readFile(new URL('../../../../scripts/desktop-package.mjs', import.meta.url), 'utf8');
	assert.match(packageScript, /relativizeSymlinks\(install/);
	assert.match(packageScript, /readlink -f/);
	assert.match(packageScript, /zstdDecompressSync/);
	assert.match(packageScript, /\.electrobun-package-linux/);
	assert.match(packageScript, /LAUNCHER_REL/);
	assert.match(desktop, /StartupWMClass=omega-notes/);
	assert.match(desktop, /Exec=omega-notes/);
	for (const flag of ['/P', '/R', '/UPDATE', '/D=', 'InstallDirRegKey', 'Uninstall\\Ômega Notes', 'WebView2', 'taskkill', 'ExecShell']) {
		assert.ok(nsis.includes(flag), `NSIS missing ${flag}`);
	}
});

test('release CI prepares stable website aliases and the homepage links to the v0.8.15 assets', async () => {
	const config = JSON.parse(await readFile(new URL('../../bridge/tauri/tauri.release.conf.json', import.meta.url), 'utf8'));
	assert.equal(config.bundle.createUpdaterArtifacts, true);
	const workflow = await readFile(new URL('../../../../.github/workflows/release.yml', import.meta.url), 'utf8');
	const quality = await readFile(new URL('../../../../.github/workflows/quality.yml', import.meta.url), 'utf8');
	const homepage = await readFile(new URL('../../../web/src/pages/index.astro', import.meta.url), 'utf8');
	assert.match(workflow, /desktop-electrobun\.mjs build/);
	assert.match(workflow, /desktop-package\.mjs linux/);
	assert.match(workflow, /desktop-package\.mjs windows/);
	assert.match(workflow, /Omega\.Notes_\*_x64-setup\.exe/);
	assert.doesNotMatch(workflow, /\.nsis\.zip/);
	assert.match(quality, /desktop-electrobun:/);
	assert.match(quality, /bun test test\//);
	assert.match(quality, /desktop-package\.mjs linux/);
	assert.match(quality, /desktop-package\.mjs windows/);
	for (const [source, alias] of [
		['*.exe', 'omega-notes-windows-x64.exe'],
		['*.deb', 'omega-notes-ubuntu-x64.deb'],
		['*.rpm', 'omega-notes-fedora-x64.rpm'],
	]) {
		assert.ok(workflow.includes(`cp release-assets/${source} release-assets/${alias}`), `Release workflow alias missing ${alias}`);
	}
	for (const asset of [
		'Omega.Notes_0.8.15_x64-setup.exe',
		'omega-notes-0.8.15-amd64.deb',
		'omega-notes-0.8.15-x86_64.rpm',
	]) {
		assert.ok(homepage.includes(`/releases/download/v0.8.15/${asset}`), `Homepage download link missing ${asset}`);
	}
});
