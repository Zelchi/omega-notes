import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { normalizeWindowsUpdaterAsset } from './release-assets.mjs';

const desktop = fileURLToPath(new URL('../apps/desktop/', import.meta.url));
const command = process.argv[2] || 'prepare';
const repository = process.env.GITHUB_REPOSITORY;
const tag = process.env.RELEASE_TAG;
if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('GITHUB_REPOSITORY deve usar dono/repositorio.');
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('RELEASE_TAG deve usar vX.Y.Z.');
const version = tag.slice(1);

const packageJson = JSON.parse(await readFile(join(desktop, 'package.json'), 'utf8'));
const electrobunConfigPath = join(desktop, 'app/electrobun/electrobun.config.ts');
const electrobunConfig = await readFile(electrobunConfigPath, 'utf8');
const backendPackagePath = join(desktop, 'backend/package.blood');
const backendPackage = await readFile(backendPackagePath, 'utf8');
const electrobunVersion = /version:\s*"([^"]+)"/.exec(electrobunConfig)?.[1];
const bloodVersion = /version:\s*"([^"]+)"/.exec(backendPackage)?.[1];
if (packageJson.version !== version
    || (command !== 'prepare' && (electrobunVersion !== version || bloodVersion !== version))) {
    throw new Error('Os manifestos desktop e a tag precisam ter a mesma versão.');
}
const publicKey = (await readFile(join(desktop, 'app/key.txt'), 'utf8')).trim();
if (!publicKey) throw new Error('Chave pública ausente.');
const endpoint = `https://github.com/${repository}/releases/latest/download/native-latest.json`;

if (command === 'prepare') {
    await Promise.all([
        writeFile(electrobunConfigPath, electrobunConfig.replace(/(version:\s*")[^"]+(")/, `$1${version}$2`)),
        writeFile(backendPackagePath, backendPackage.replace(/(version:\s*")[^"]+(")/, `$1${version}$2`)),
        writeFile(join(desktop, 'backend/src/updates/config.blood'),
            `namespace omega_notes.updater_config\n\npub const ENDPOINT: str = ${JSON.stringify(endpoint)}\npub const PUBKEY: str = ${JSON.stringify(publicKey)}\npub const CURRENT_VERSION: str = ${JSON.stringify(version)}\n`),
    ]);
} else if (command === 'sign') {
    const directory = process.argv[3] || join(desktop, 'release');
    const files = [];
    const walk = async (folder, rel = '') => {
        for (const entry of await readdir(folder, { withFileTypes: true })) {
            const next = join(rel, entry.name);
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
    windowsExe = relative(directory, normalizedWindows);
    packages.push(windowsExe);
    const signingKey = process.env.UPDATER_PRIVATE_KEY;
    if (!signingKey) throw new Error('Configure UPDATER_PRIVATE_KEY.');
    const signingPassword = process.env.UPDATER_PRIVATE_PASSWORD || '';
    const verifier = process.env.OMEGA_VERIFY_BACKEND || join(desktop, 'backend/omega-notes-backend');
    const signatures = {};
    const keyDirectory = await mkdtemp(join(tmpdir(), 'omega-updater-'));
    try {
        const keyPath = join(keyDirectory, 'updater.key');
        await writeFile(keyPath, Buffer.from(signingKey, 'base64'), { mode: 0o600 });
        for (const relPath of packages) {
            const file = join(directory, relPath);
            if ((await stat(file)).size === 0) throw new Error(`Pacote vazio: ${relPath}`);
            const miniSigPath = join(keyDirectory, `${basename(file)}.minisig`);
            const result = spawnSync('minisign', [
                '-S',
                '-s', keyPath,
                '-m', file,
                '-x', miniSigPath,
                '-c', 'signature from Omega Notes updater secret key',
                '-t', `timestamp:${Math.floor(Date.now() / 1000)}\tfile:${basename(file)}`,
            ], { input: `${signingPassword}\n`, encoding: 'utf8' });
            if (result.error || result.status !== 0) {
                let details = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n').trim();
                for (const secret of [signingKey, signingPassword].filter(Boolean)) {
                    details = details.replaceAll(secret, '[REDACTED]');
                }
                throw new Error(`Não foi possível assinar ${relPath}. Confira UPDATER_PRIVATE_KEY/UPDATER_PRIVATE_PASSWORD.` + (details ? `\n${details.slice(0, 8000)}` : ' Sem detalhes capturados.'));
            }
            const signatureBox = await readFile(miniSigPath, 'utf8');
            if (!signatureBox.trim()) throw new Error(`Assinatura ausente: ${relPath}`);
            const signature = Buffer.from(signatureBox, 'utf8').toString('base64');
            await writeFile(`${file}.sig`, signature);
            const verify = spawnSync(verifier, ['--verify-update', file, `${file}.sig`], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
            if (verify.status !== 0) throw new Error(`A assinatura de ${relPath} não corresponde à chave pública do app.`);
            signatures[basename(relPath).split('.').at(-1)] = { url: `https://github.com/${repository}/releases/download/${tag}/${encodeURIComponent(basename(file))}`, signature };
        }
    } finally {
        await rm(keyDirectory, { recursive: true, force: true });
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
