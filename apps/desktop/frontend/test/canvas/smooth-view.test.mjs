import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from '../support/bun-test.mjs';
import { createViewZoomController } from '../../src/pages/canvas/model/smooth-view.ts';

const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

test('view zoom animates toward the target scale while preserving the anchored point', () => {
	const previousWindow = globalThis.window;
	const previousRaf = globalThis.requestAnimationFrame;
	const previousCancel = globalThis.cancelAnimationFrame;
	const previousNow = performance.now;
	globalThis.window = { matchMedia: () => ({ matches: false }) };
	let now = 0;
	let frameCallback;
	performance.now = () => now;
	globalThis.requestAnimationFrame = callback => {
		frameCallback = callback;
		return 1;
	};
	globalThis.cancelAnimationFrame = () => {
		frameCallback = undefined;
	};
	try {
		let view = { x: 0, y: 0, scale: 1 };
		const zoom = createViewZoomController({
			getView: () => view,
			applyView: next => { view = next; },
			minScale: 0.5,
			maxScale: 2,
			durationMs: 180,
		});
		zoom.zoomByFactor(1.2, 100, 50);
		assert.equal(view.scale, 1);
		now = 90;
		frameCallback?.(90);
		assert.ok(view.scale > 1 && view.scale < 1.2);
		assert.ok(Math.abs((view.x + 100 * view.scale) - 100) < 1e-9);
		assert.ok(Math.abs((view.y + 50 * view.scale) - 50) < 1e-9);
		now = 180;
		frameCallback?.(180);
		assert.ok(Math.abs(view.scale - 1.2) < 1e-9);
		assert.ok(Math.abs(view.x - -20) < 1e-9);
		assert.ok(Math.abs(view.y - -10) < 1e-9);

		zoom.zoomByFactor(10, 100, 50);
		now = 270;
		frameCallback?.(270);
		zoom.complete();
		assert.equal(view.scale, 2);
	} finally {
		performance.now = previousNow;
		if (previousRaf === undefined) delete globalThis.requestAnimationFrame;
		else globalThis.requestAnimationFrame = previousRaf;
		if (previousCancel === undefined) delete globalThis.cancelAnimationFrame;
		else globalThis.cancelAnimationFrame = previousCancel;
		if (previousWindow === undefined) delete globalThis.window;
		else globalThis.window = previousWindow;
	}
});

test('both graph canvases use smooth view zoom and note summaries keep identity during preload', async () => {
	const [staticGraph, dynamicGraph, notesLibrary, pdfReader, pdfRenderer] = await Promise.all([
		source('../../src/pages/canvas/ui/graph-canvas/controller.ts'),
		source('../../src/pages/canvas/ui/dynamic-graph/controller.ts'),
		source('../../src/entities/note/model/notes-library.ts'),
		source('../../src/features/manage-pdfs/ui/pdf-reader.tsx'),
		source('../../src/features/manage-pdfs/model/page-renderer.ts'),
	]);
	assert.match(staticGraph, /createViewZoomController\(\{/);
	assert.match(staticGraph, /viewZoom\.zoomBy\(amount/);
	assert.match(staticGraph, /viewZoom\.zoomByFactor\(Math\.exp\(-delta \* 0\.001\)/);
	assert.match(dynamicGraph, /createViewZoomController\(\{/);
	assert.match(dynamicGraph, /viewZoom\.zoomByFactor\(factor/);
	assert.match(dynamicGraph, /viewZoom\.zoomByFactor\(Math\.exp\(-delta \* 0\.001\)/);
	assert.match(notesLibrary, /let displayedCache = new Map<string, NoteSummary>\(\)/);
	assert.match(notesLibrary, /const current = untrack\(notes\);/);
	assert.match(pdfReader, /PDF_ZOOM_ANIMATION_MS = 160/);
	assert.match(pdfReader, /requestAnimationFrame\(tick\)/);
	assert.match(pdfReader, /onPageResized: clearPageZoomPreview/);
	assert.match(pdfRenderer, /options\.onPageResized\?\.\(pageNumber\)/);
});
