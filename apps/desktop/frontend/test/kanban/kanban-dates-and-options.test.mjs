import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { currentDateKey, daysUntilDueDate } from '../../src/features/manage-kanban/model/kanban-dates.ts';
import { noteOptionsLayout } from '../../src/features/manage-kanban/model/note-options-position.ts';

test('due date distance counts whole days from the current local date', () => {
	const now = new Date(2026, 11, 5);
	assert.equal(currentDateKey(now), '2026-12-05');
	assert.equal(daysUntilDueDate('2026-12-10', now), 5);
	assert.equal(daysUntilDueDate('2026-12-05', now), 0);
	assert.equal(daysUntilDueDate('2026-11-28', now), -7);
});

test('the note options list opens below the input when there is room', () => {
	assert.deepEqual(
		noteOptionsLayout({ left: 100, top: 300, bottom: 320, width: 200 }, { width: 1000, height: 800 }, 3, false),
		{ left: 100, top: 324, width: 200, maxHeight: 104 },
	);
});

test('the note options list opens above and clamps to the viewport', () => {
	assert.deepEqual(
		noteOptionsLayout({ left: 100, top: 300, bottom: 780, width: 200 }, { width: 1000, height: 800 }, 3, false),
		{ left: 100, top: 192, width: 200, maxHeight: 104 },
	);
	assert.deepEqual(
		noteOptionsLayout({ left: 990, top: 300, bottom: 320, width: 200 }, { width: 1000, height: 800 }, 0, true).left,
		792,
	);
});
