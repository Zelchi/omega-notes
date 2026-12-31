import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from '../support/bun-test.mjs';
import { isPageHidden, onPageVisibilityChange } from '../../src/shared/lib/page-visibility.ts';

const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

test('page visibility helper tracks document.hidden and unsubscribes cleanly', () => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
	let listener;
	const mock = {
		hidden: false,
		addEventListener(type, callback) { if (type === 'visibilitychange') listener = callback; },
		removeEventListener(type, callback) { if (type === 'visibilitychange' && callback === listener) listener = undefined; },
	};
	Object.defineProperty(globalThis, 'document', { configurable: true, value: mock });
	try {
		const changes = [];
		const stop = onPageVisibilityChange(hidden => changes.push(hidden));
		assert.equal(isPageHidden(), false);
		mock.hidden = true;
		listener();
		assert.equal(isPageHidden(), true);
		mock.hidden = false;
		listener();
		assert.deepEqual(changes, [true, false]);
		stop();
		assert.equal(listener, undefined);
	} finally {
		if (previous) Object.defineProperty(globalThis, 'document', previous);
		else delete globalThis.document;
	}
});

test('hidden page pauses background animations, canvas polling, CSS animations and note polling', async () => {
	const [app, style, notes, ascii, canvas] = await Promise.all([
		source('../../src/app/index.tsx'),
		source('../../src/app/style.css.ts'),
		source('../../src/entities/note/model/notes-library.ts'),
		source('../../src/shared/ui/ascii-backdrop/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(app, /syncPageVisibility\(isPageHidden\(\)\)/);
	assert.match(app, /document\.documentElement\.dataset\.pageHidden = "true"/);
	assert.match(style, /html\[data-page-hidden="true"\] \*/);
	assert.match(style, /animationPlayState: "paused"/);
	assert.match(notes, /if \(!isPageHidden\(\)\) startPolling\(\);/);
	assert.match(notes, /onPageVisibilityChange\(hidden => \{[\s\S]*?if \(hidden\) stopPolling\(\);[\s\S]*?else if \(!stopped\) \{ startPolling\(\); void refresh\(\); \}/);
	assert.match(ascii, /onPageVisibilityChange\(hidden => \{[\s\S]*?if \(hidden\) handle\.pause\(\);[\s\S]*?else handle\.play\(\);/);
	assert.match(ascii, /if \(isPageHidden\(\)\) mountedHandle\.pause\(\)/);
	assert.match(canvas, /private onDocumentVisibilityChange = \(\): void => \{[\s\S]*?this\.stopResizePoll\(\);[\s\S]*?this\.startResizePoll\(\);[\s\S]*?this\.handleResize\(\);[\s\S]*?this\.redrawLayers\(\);/);
});
