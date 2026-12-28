import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from '../support/bun-test.mjs';
import { noteImageUrl, resolveNoteImageSource } from '../../src/pages/notes/model/note-image-url.ts';

test('Electron image URLs remain scoped to both vault and image IDs', () => {
    assert.equal(noteImageUrl('vault-id', 'image-id'), 'omega-image://vault-id/image-id');
    assert.equal(noteImageUrl('vault/id', 'image id'), 'omega-image://vault%2Fid/image%20id');
    assert.equal(resolveNoteImageSource('image-id', 'vault-id', true), 'omega-image://vault-id/image-id');
});

test('PDF.js static assets resolve via omega-image:// on Electron', async () => {
	const [reader, cover] = await Promise.all([
		readFile(new URL('../../src/features/manage-pdfs/ui/pdf-reader.tsx', import.meta.url), 'utf8'),
		readFile(new URL('../../src/features/manage-pdfs/ui/pdf-cover-thumbnail.tsx', import.meta.url), 'utf8'),
	]);
	for (const source of [reader, cover]) {
		assert.doesNotMatch(source, /VITE_DESKTOP_RUNTIME/);
		assert.match(source, /omega-image:\/\/static\/pdfjs\/\$\{directory\}\//);
	}
});

test('legacy data URLs remain a direct image source', async () => {
	const controller = await readFile(new URL('../../src/pages/notes/ui/note-image-node/controller.ts', import.meta.url), 'utf8');
	assert.equal(resolveNoteImageSource('data:image/png;base64,AA==', '', false), 'data:image/png;base64,AA==');
	assert.equal(resolveNoteImageSource('image-id', 'vault-id', true), 'omega-image://vault-id/image-id');
	assert.equal(resolveNoteImageSource('image-id', 'vault-id', false), '');
	assert.match(controller, /resolveNoteImageSource\(key, props\.vaultId, isDesktopRuntime\(\)\)/);
});
