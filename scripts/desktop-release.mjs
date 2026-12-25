import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { normalizeWindowsUpdaterAsset } from './desktop-release-assets.mjs';

const desktop = fileURLToPath(new URL('../apps/desktop/', import.meta.url));
const command = process.argv[2] || 'prepare';
const repository = process.env.GITHUB_REPOSITORY;
const tag = process.env.RELEASE_TAG;
if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('GITHUB_REPOSITORY deve usar dono/repositorio.');
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('RELEASE_TAG deve usar vX.Y.Z.');
const version = tag.slice(1);

const packageJson = JSON.parse(await readFile(join(desktop, 'package.json'), 'utf8'));
const backendCargo = await readFile(join(desktop, 'backend/Cargo.toml'), 'utf8');
const tauriCargo = await readFile(join(desktop, 'bridge/tauri/Cargo.toml'), 'utf8');
const tauriConfigPath = join(desktop, 'bridge/tauri/tauri.conf.json');
const tauriConfig = JSON.parse(await readFile(tauriConfigPath, 'utf8'));
const electrobunConfigPath = join(desktop, 'bridge/electrobun/electrobun.config.ts');
const electrobunConfig = existsSync(electrobunConfigPath) ? await readFile(electrobunConfigPath, 'utf8') : null;
const backendBloodPackage = existsSync(join(desktop, 'backend-blood/package.blood')) ? await readFile(join(desktop, 'backend-blood/package.blood'), 'utf8') : null;
if (packageJson.version !== version
    || /^version\s*=\s*"([^"]+)"/m.exec(backendCargo)?.[1] !== version
    || /^version\s*=\s*"([^"]+)"/m.exec(tauriCargo)?.[1] !== version
    || tauriConfig.version !== version) {
    throw new Error('Os manifestos desktop e a tag precisam ter a mesma versão.');
}
const publicKey = (await readFile(join(desktop, 'bridge/key.txt'), 'utf8')).trim();
if (!publicKey) throw new Error('Chave pública ausente.');
const endpoint = `https://github.com/${repository}/releases/latest/download/native-latest.json`;

if (command === 'prepare') {
    await writeFile(join(desktop, 'bridge/electron/updater.json'), JSON.stringify({ endpoint, pubkey: publicKey }, null, 2) + '\n');
    tauriConfig.plugins.updater.pubkey = publicKey;
    tauriConfig.plugins.updater.endpoints = [endpoint];
    await writeFile(tauriConfigPath, JSON.stringify(tauriConfig, null, '\t') + '\n');
    if (electrobunConfig !== null) {
        const updated = electrobunConfig
            .replace(/(version:\s*")[^"]+(")/, `$1${version}$2`);
        await writeFile(electrobunConfigPath, updated);
    }
    if (backendBloodPackage !== null) {
        await writeFile(join(desktop, 'backend-blood/package.blood'), backendBloodPackage.replace(/(version:\s*")[^"]+(")/, `$1${version}$2`));
        await writeFile(join(desktop, 'backend-blood/src/updater_config.blood'),
            `namespace omega_notes.updater_config\n\npub const ENDPOINT: str = ${JSON.stringify(endpoint)}\npub const PUBKEY: str = ${JSON.stringify(publicKey)}\npub const CURRENT_VERSION: str = ${JSON.stringify(version)}\n`);
    }
} else if (command === 'sign') {
    const directory = process.argv[3] || join(desktop, 'release');
    const files = [];
    const walk = async (folder, relative = '') => {
        for (const entry of await readdir(folder, { withFileTypes: true })) {
            const next = join(relative, entry.name);
            if (entry.isDirectory()) await walk(join(folder, entry.name), next);
            else if (entry.isFile()) files.push(next);
        }
    };
    await walk(directory);
    const unique = (suffix, description) => {
        const matches = files.filter(file => file.endsWith(suffix));
        if (matches.length !== 1) throw new Error(`Exatamente ${description} é obrigatório.`);
        return matches[0];
    };
    const packages = [unique('.deb', 'um pacote .deb'), unique('.rpm', 'um pacote .rpm')];
    let windowsExe = unique('.exe', 'um instalador .exe');
    const normalizedWindows = await normalizeWindowsUpdaterAsset(join(directory, windowsExe));
    windowsExe = normalizedWindows.slice(directory.length + 1);
    packages.push(windowsExe);
    const signingKey = process.env.CARGO_PACKAGER_SIGN_PRIVATE_KEY || process.env.UPDATER_PRIVATE_KEY;
    if (!signingKey) throw new Error('Configure CARGO_PACKAGER_SIGN_PRIVATE_KEY ou UPDATER_PRIVATE_KEY.');
    const signingPassword = process.env.CARGO_PACKAGER_SIGN_PRIVATE_KEY_PASSWORD
        || process.env.UPDATER_PRIVATE_PASSWORD
        || process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD
        || '';
    const signEnv = {
        ...process.env,
        CARGO_PACKAGER_SIGN_PRIVATE_KEY: signingKey,
        CARGO_PACKAGER_SIGN_PRIVATE_KEY_PASSWORD: signingPassword,
    };
    const signatures = {};
    for (const relative of packages) {
        const file = join(directory, relative);
        if (!(await readFile(file)).length) throw new Error(`Pacote vazio: ${relative}`);
        const result = spawnSync('cargo', ['packager', 'signer', 'sign', file], { env: signEnv, stdio: ['ignore', 'pipe', 'pipe'] });
        if (result.status !== 0) {
            let details = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n').trim();
            for (const secret of [signingKey, signingPassword, process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD].filter(Boolean)) {
                details = details.replaceAll(secret, '[REDACTED]');
            }
            throw new Error(`Não foi possível assinar ${relative}. Confira a configuração do signer.` + (details ? `\n${details.slice(0, 8000)}` : ' Sem detalhes capturados.'));
        }
        const signature = (await readFile(`${file}.sig`, 'utf8')).trim();
        if (!signature) throw new Error(`Assinatura ausente: ${relative}.sig`);
        const verifier = process.env.OMEGA_VERIFY_BACKEND || join(desktop, 'backend/target/release/omega-notes-backend');
        const verify = spawnSync(verifier, ['--verify-update', file, `${file}.sig`], { stdio: ['ignore', 'pipe', 'pipe'] });
        if (verify.status !== 0) throw new Error(`A assinatura de ${relative} não corresponde à chave pública do app.`);
        signatures[basename(relative).split('.').at(-1)] = { url: `https://github.com/${repository}/releases/download/${tag}/${encodeURIComponent(basename(file))}`, signature };
    }
    const exeSignature = (await readFile(join(directory, `${windowsExe}.sig`), 'utf8')).trim();
    const changelog = await readFile(new URL('../changelog.md', import.meta.url), 'utf8');
    const heading = `## ${tag}`;
    const start = changelog.indexOf(heading + '\n');
    if (start < 0) throw new Error(`Notas ausentes para ${tag}.`);
    const rest = changelog.slice(start + heading.length).trimStart();
    const next = rest.indexOf('\n## ');
    const notes = (next < 0 ? rest : rest.slice(0, next)).trim();
    if (!notes) throw new Error('Notas vazias.');
    const manifest = {
        version,
        notes,
        pub_date: new Date().toISOString(),
        packages: { 'linux-x86_64': { deb: signatures.deb, rpm: signatures.rpm } },
        platforms: {
            'linux-x86_64': signatures.deb,
            'windows-x86_64': {
                url: `https://github.com/${repository}/releases/download/${tag}/${encodeURIComponent(basename(windowsExe))}`,
                signature: exeSignature,
            },
        },
    };
    await writeFile(join(directory, 'native-latest.json'), JSON.stringify(manifest, null, 2) + '\n');
} else {
    throw new Error('Use prepare ou sign.');
}
