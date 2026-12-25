import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { noteImageUrl, resolveNoteImageSource } from '../src/pages/notes/model/note-image-url.ts';
import { setElectrobunMediaUrls } from '../src/shared/lib/desktop.ts';

test('Electron image URLs remain scoped to both vault and image IDs', () => {
    assert.equal(
        noteImageUrl('vault-id', 'image-id', 'electron'),
        'omega-image://vault-id/image-id',
    );
    assert.equal(
        noteImageUrl('vault/id', 'image id', 'electron'),
        'omega-image://vault%2Fid/image%20id',
    );
});

test('Tauri image URLs use the Windows localhost custom-protocol origin', () => {
    assert.equal(
        noteImageUrl('vault-id', 'image-id', 'tauri'),
        'http://omega-image.localhost/vault-id/image-id',
    );
    assert.equal(
        noteImageUrl('vault/id', 'image id', 'tauri'),
        'http://omega-image.localhost/vault%2Fid/image%20id',
    );
});

test('Electrobun image URLs use the tokenized loopback media server', () => {
    setElectrobunMediaUrls('http://127.0.0.1:4321/image/token-123', 'http://127.0.0.1:4321/stage-drop/token-123');
    assert.equal(noteImageUrl('vault-id', 'image-id', 'electrobun'), 'http://127.0.0.1:4321/image/token-123/vault-id/image-id');
    assert.equal(noteImageUrl('vault/id', 'image id', 'electrobun'), 'http://127.0.0.1:4321/image/token-123/vault%2Fid/image%20id');
    assert.equal(resolveNoteImageSource('image-id', 'vault-id', true, 'electrobun'), 'http://127.0.0.1:4321/image/token-123/vault-id/image-id');
});

test('Electrobun PDF.js static assets resolve from views://mainview or ./ relative paths', async () => {
	const [reader, cover] = await Promise.all([
		readFile(new URL('../src/features/manage-pdfs/ui/pdf-reader.tsx', import.meta.url), 'utf8'),
		readFile(new URL('../src/features/manage-pdfs/ui/pdf-cover-thumbnail.tsx', import.meta.url), 'utf8'),
	]);
	for (const source of [reader, cover]) {
		assert.match(source, /VITE_DESKTOP_RUNTIME === "electrobun"/);
		assert.match(source, /new URL\(`\$\{import\.meta\.env\.BASE_URL\}pdfjs\/\$\{directory\}\/`, window\.location\.href\)\.href/);
	}
});

test('legacy data URLs remain a direct image source', async () => {
	const controller = await readFile(new URL('../src/pages/notes/ui/note-image-node/controller.ts', import.meta.url), 'utf8');
	assert.equal(resolveNoteImageSource('data:image/png;base64,AA==', '', false), 'data:image/png;base64,AA==');
	assert.equal(resolveNoteImageSource('image-id', 'vault-id', true, 'electron'), 'omega-image://vault-id/image-id');
	assert.equal(resolveNoteImageSource('image-id', 'vault-id', true, 'tauri'), 'http://omega-image.localhost/vault-id/image-id');
	assert.equal(resolveNoteImageSource('image-id', 'vault-id', false), '');
	assert.match(controller, /resolveNoteImageSource\(key, props\.vaultId, isDesktopRuntime\(\)\)/);
});
