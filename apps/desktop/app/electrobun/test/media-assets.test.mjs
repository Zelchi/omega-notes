import { test } from '../../../frontend/test/bun-test.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createMediaAssets } from '../src/bun/media-assets.ts';

const start = async (t, options = {}) => {
    const temp = await mkdtemp(join(tmpdir(), 'omega-media-assets-'));
    const assets = createMediaAssets({
        token: 'test-token',
        tempRoot: temp,
        resolveImagePath: async (vaultId, imageId) => {
            if (options.throwVaultChanged) throw new Error('NOTE_IMAGE_VAULT_CHANGED');
            return join(temp, `${imageId}.png`);
        },
    });
    t.after(async () => { await assets.stop(); await rm(temp, { recursive: true, force: true }); });
    return { temp, assets };
};

test('serves note images with token scoping, no-store and nosniff headers', async t => {
    const { temp, assets } = await start(t);
    const vaultId = randomUUID(), imageId = randomUUID();
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    await writeFile(join(temp, `${imageId}.png`), bytes);
    const response = await fetch(`${assets.imageBaseUrl}/${vaultId}/${imageId}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
});

test('rejects wrong tokens, traversal, invalid UUIDs and inactive vault images', async t => {
    const { assets } = await start(t, { throwVaultChanged: true });
    const vaultId = randomUUID(), imageId = randomUUID();
    assert.equal((await fetch(`${assets.origin}/image/wrong/${vaultId}/${imageId}`)).status, 404);
    assert.equal((await fetch(`${assets.imageBaseUrl}/${vaultId}/..%2Foutside`)).status, 404);
    assert.equal((await fetch(`${assets.imageBaseUrl}/not-a-uuid/${imageId}`)).status, 404);
    assert.equal((await fetch(`${assets.imageBaseUrl}/${vaultId}/${imageId}`)).status, 403);
    assert.equal((await fetch(`${assets.imageBaseUrl}/${vaultId}/${imageId}`, { method: 'POST' })).status, 405);
});

test('stages dropped files privately for imports and cleans them on stop', async t => {
    const { assets } = await start(t);
    const preflight = await fetch(`${assets.stageDropUrl}?name=Nota.pdf`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
    assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /POST/);
    assert.equal((await fetch(`${assets.origin}/stage-drop/wrong`, { method: 'OPTIONS' })).status, 404);
    const payload = new Uint8Array(70_000).fill(7);
    const response = await fetch(`${assets.stageDropUrl}?name=${encodeURIComponent('../../Nota.pdf')}`, {
        method: 'POST',
        body: payload,
    });
    assert.equal(response.status, 200);
    const { path, size } = await response.json();
    assert.equal(size, payload.length);
    assert.ok(path.endsWith('-Nota.pdf'));
    assert.deepEqual(new Uint8Array(await readFile(path)), payload);
    await assets.cleanup();
    await assert.rejects(readFile(path));
    assert.equal((await fetch(`${assets.origin}/stage-drop/wrong`, { method: 'POST', body: 'x' })).status, 404);
});
