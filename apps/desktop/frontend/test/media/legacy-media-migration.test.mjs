import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { getNote, listDeletedNotes, setNotesVaultId } from '../../src/entities/note/api/browser-notes.repository.ts';

test('browser storage preserves legacy audio and video elements in active and deleted notes', async () => {
	const storage = new Map();
	const previousStorage = globalThis.localStorage;
	globalThis.localStorage = {
		getItem: key => storage.get(key) ?? null,
		setItem: (key, value) => storage.set(key, value),
	};
	setNotesVaultId('legacy-media-test');
	const note = {
		id: 'legacy-note',
		title: 'Legacy media',
		preview: 'old cached preview',
		updatedAt: 1,
		document: {
			format: 'omega-document',
			version: 1,
			page: { width: 794, height: 1123 },
			elements: [
				{ type: 'text', id: 'text', x: 0, y: 0, width: 100, height: 40, text: 'Keep', alignment: 'left' },
				{ type: 'image', id: 'image', x: 0, y: 50, width: 100, height: 100, imageId: 'image' },
				{ type: 'audio', id: '00000000-0000-7000-8000-000000000003', x: 0, y: 160, width: 360, height: 54, audioId: '00000000-0000-7000-8000-000000000004', extension: 'mp3', volume: 0.5 },
				{ type: 'video', id: '00000000-0000-7000-8000-000000000005', x: 0, y: 210, width: 360, height: 203, videoId: '00000000-0000-7000-8000-000000000006', extension: 'mp4' },
			],
		},
	};
	const notesKey = 'omega-notes.notes.v1:legacy-media-test';
	storage.set(notesKey, JSON.stringify([note]));
	storage.set(`${notesKey}:deleted`, JSON.stringify([note]));

	try {
		const active = await getNote('legacy-media-test', 'legacy-note');
		const deleted = await listDeletedNotes();
		for (const migrated of [active, deleted[0]]) {
			assert.equal(Object.hasOwn(migrated, 'preview'), false);
			assert.deepEqual(migrated.document.elements.map(element => element.type), ['text', 'image', 'audio', 'video']);
			assert.equal(migrated.document.elements[2].audioId, '00000000-0000-7000-8000-000000000004');
			assert.equal(migrated.document.elements[2].volume, 0.5);
			assert.equal(migrated.document.elements[3].videoId, '00000000-0000-7000-8000-000000000006');
		}
		for (const key of [notesKey, `${notesKey}:deleted`]) {
			const stored = JSON.parse(storage.get(key))[0];
			assert.equal(Object.hasOwn(stored, 'preview'), false);
			assert.deepEqual(stored.document.elements.map(element => element.type), ['text', 'image', 'audio', 'video']);
		}
	} finally {
		setNotesVaultId(undefined);
		if (previousStorage === undefined) delete globalThis.localStorage;
		else globalThis.localStorage = previousStorage;
	}
});
