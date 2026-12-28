import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { clampContextMenu, CONTEXT_MENU_MARGIN } from '../../src/pages/notes/ui/note-text-node/context-menu.ts';

test('context menu position is clamped to the viewport with a margin', () => {
	const previous = globalThis.window;
	globalThis.window = { innerWidth: 1000, innerHeight: 800 };
	try {
		assert.equal(CONTEXT_MENU_MARGIN, 8);
		assert.deepEqual(clampContextMenu(500, 400, 220, 112), { x: 500, y: 400 });
		assert.deepEqual(clampContextMenu(0, 0, 220, 112), { x: 8, y: 8 });
		assert.deepEqual(clampContextMenu(1000, 800, 220, 112), { x: 772, y: 680 });
		assert.deepEqual(clampContextMenu(0, 0, 220, 112, 20), { x: 20, y: 20 });
	} finally {
		globalThis.window = previous;
	}
});
