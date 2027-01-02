import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { readFile } from 'node:fs/promises';
import {
	CANVAS_MAX_POINTS,
	CANVAS_MAX_TEXT_LENGTH,
	canvasElementMediaSource,
	cloneCanvasNoteDocument,
	computeCanvasPointsBounds,
	createEmptyCanvasDocument,
	decodeCanvasNoteDocument,
	removeCanvasMediaReference,
} from '../../src/entities/note/model/canvas-document.ts';
import { documentMediaSources, documentText, documentTextElements, summarizeNote } from '../../src/entities/note/index.ts';
import { renameResolvedNoteLinks } from '../../src/entities/note/model/note-links.ts';
import * as browserNotes from '../../src/entities/note/api/browser-notes.repository.ts';
import { mockDesktop } from '../support/helpers.mjs';
import { renderCanvasElementScene } from '../../src/features/manage-canvas-note/model/rough-renderer.ts';

const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const sampleElement = (overrides = {}) => ({
	id: uuid(1),
	type: 'rectangle',
	x: 10,
	y: 20,
	width: 120,
	height: 80,
	rotation: 0,
	stroke: '#f0f0f1',
	fill: 'transparent',
	strokeWidth: 2,
	strokeStyle: 'solid',
	fillStyle: 'hachure',
	roughness: 1.4,
	opacity: 100,
	seed: 7,
	...overrides,
});

const storageHarness = t => {
	const previous = globalThis.localStorage;
	const data = new Map();
	globalThis.localStorage = {
		getItem: key => data.get(key) ?? null,
		setItem: (key, value) => data.set(key, String(value)),
		removeItem: key => data.delete(key),
	};
	t.after(() => {
		if (previous === undefined) delete globalThis.localStorage;
		else globalThis.localStorage = previous;
		browserNotes.setNotesVaultId(undefined);
	});
	return data;
};

test('canvas document defaults and decoder validate shapes, text, and media', () => {
	assert.deepEqual(createEmptyCanvasDocument(), {
		format: 'omega-canvas',
		version: 1,
		background: '#18181a',
		grid: true,
		elements: [],
	});
	const document = decodeCanvasNoteDocument({
		format: 'omega-canvas',
		version: 1,
		elements: [
			{ id: uuid(1), type: 'rectangle', x: 0, y: 0, width: 10, height: 20 },
			{ id: uuid(2), type: 'text', x: 5, y: 5, text: 'Hello', fontSize: 22, bold: true, italic: true, underline: true, strike: true, textBox: true, autoTextBox: true, containerId: uuid(1), textAlign: 'center' },
			{ id: uuid(3), type: 'image', x: 0, y: 0, width: 120, height: 80, imageId: uuid(9), locked: true },
			{ id: uuid(4), type: 'audio', x: 0, y: 0, width: 340, height: 54, audioId: uuid(8), extension: 'mp3' },
			{ id: uuid(5), type: 'video', x: 0, y: 0, width: 360, height: 203, dataUrl: 'data:video/mp4;base64,AAAA', extension: 'mp4' },
		],
	});
	assert.equal(document.elements.length, 5);
	assert.equal(document.elements[0].stroke, '#f0f0f1');
	assert.equal(document.elements[1].text, 'Hello');
	assert.equal(document.elements[1].bold, true);
	assert.equal(document.elements[1].italic, true);
	assert.equal(document.elements[1].underline, true);
	assert.equal(document.elements[1].strike, true);
	assert.equal(document.elements[1].textBox, true);
	assert.equal(document.elements[1].autoTextBox, true);
	assert.equal(document.elements[1].containerId, uuid(1));
	assert.equal(document.elements[1].textAlign, 'center');
	assert.equal(CANVAS_MAX_TEXT_LENGTH, 4000);
	assert.equal(decodeCanvasNoteDocument({
		format: 'omega-canvas',
		elements: [sampleElement({ id: uuid(6), type: 'text', text: 'x'.repeat(CANVAS_MAX_TEXT_LENGTH) })],
	}).elements[0].text.length, CANVAS_MAX_TEXT_LENGTH);
	assert.throws(() => decodeCanvasNoteDocument({
		format: 'omega-canvas',
		elements: [sampleElement({ id: uuid(7), type: 'text', text: 'x'.repeat(CANVAS_MAX_TEXT_LENGTH + 1) })],
	}), /INVALID_CANVAS_DOCUMENT/);
	assert.equal(document.elements[2].imageId, uuid(9));
	assert.equal(document.elements[2].locked, true);
	assert.equal(document.elements[3].volume, 0.5);
	assert.equal(document.elements[4].extension, 'mp4');
	assert.deepEqual(canvasElementMediaSource(document.elements[2]), { type: 'image', imageId: uuid(9) });
	assert.deepEqual(canvasElementMediaSource(document.elements[3]), { type: 'audio', audioId: uuid(8), extension: 'mp3' });
	assert.deepEqual(canvasElementMediaSource(document.elements[4]), { type: 'video', dataUrl: 'data:video/mp4;base64,AAAA', extension: 'mp4' });

	const invalid = [
		null,
		{ format: 'omega-canvas', version: 2 },
		{ format: 'omega-document', version: 1, page: { width: 1, height: 1 }, elements: [] },
		{ format: 'omega-canvas', elements: [sampleElement({ id: 'not-a-uuid' })] },
		{ format: 'omega-canvas', elements: [sampleElement(), sampleElement()] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'triangle' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ opacity: 101 })] },
		{ format: 'omega-canvas', elements: [sampleElement({ points: Array.from({ length: CANVAS_MAX_POINTS + 1 }, () => [0, 0]) })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'image', width: 100, height: 100 })] },
		{ format: 'omega-canvas', elements: [sampleElement({ locked: 'yes' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', bold: 'yes' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', italic: 1 })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', underline: 'yes' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', strike: 0 })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', textBox: 'yes' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', autoTextBox: true })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', containerId: 'bad' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', containerId: uuid(99) })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'text', text: 'Hello', textAlign: 'justify' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'image', width: 100, height: 100, imageId: 'bad' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'image', width: 0, height: 100, imageId: uuid(9) })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'audio', width: 100, height: 30, audioId: uuid(8), extension: 'exe' })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'audio', width: 100, height: 30, audioId: uuid(8), extension: 'mp3', volume: 2 })] },
		{ format: 'omega-canvas', elements: [sampleElement({ type: 'video', width: 100, height: 30, videoId: uuid(8), extension: 'exe' })] },
	];
	for (const value of invalid) {
		assert.throws(() => decodeCanvasNoteDocument(value), /INVALID_CANVAS_DOCUMENT/);
	}
});

test('canvas documents expose text and media for summaries and links', () => {
	const document = {
		format: 'omega-canvas',
		version: 1,
		background: '#18181a',
		grid: true,
		elements: [
			sampleElement({ id: uuid(1), type: 'text', text: 'Veja [[Outra nota]]', stroke: '#f0f0f1' }),
			sampleElement({ id: uuid(2), type: 'image', width: 100, height: 80, imageId: uuid(9) }),
			sampleElement({ id: uuid(3), type: 'audio', width: 340, height: 54, audioId: uuid(8), extension: 'mp3' }),
		],
	};
	assert.equal(documentText(document), 'Veja [[Outra nota]]');
	assert.deepEqual(documentTextElements(document), [{ id: uuid(1), text: 'Veja [[Outra nota]]' }]);
	assert.equal(documentMediaSources(document).length, 2);
	const summary = summarizeNote({ id: uuid(50), title: 'Board', document, updatedAt: 1 });
	assert.equal(summary.hasContent, true);
	assert.equal(summary.hasText, true);
	assert.equal(summary.links.includes('Outra nota'), true);
	assert.equal(summary.studyContentCharacters, 'Veja [[Outra nota]]'.length);

	const renamed = renameResolvedNoteLinks(
		document,
		'Outra nota',
		'Nova nota',
		[{ id: uuid(50), title: 'Board' }, { id: uuid(60), title: 'Outra nota' }],
		uuid(60),
	);
	assert.equal(renamed.elements[0].text, 'Veja [[Nova nota]]');
});

test('cloning, bounds, and media removal keep canvas documents isolated', () => {
	const document = decodeCanvasNoteDocument({
		format: 'omega-canvas',
		elements: [
			sampleElement({ id: uuid(1), type: 'freedraw', points: [[1, 2], [4, 8]], pressures: [0.4, 0.8] }),
			sampleElement({ id: uuid(2), type: 'image', imageId: uuid(9) }),
		],
	});
	const cloned = cloneCanvasNoteDocument(document);
	cloned.elements[0].points[0][0] = 99;
	cloned.elements[0].pressures[0] = 0;
	assert.deepEqual(document.elements[0].points, [[1, 2], [4, 8]]);
	assert.deepEqual(document.elements[0].pressures, [0.4, 0.8]);
	assert.deepEqual(computeCanvasPointsBounds([]), { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1 });
	assert.deepEqual(computeCanvasPointsBounds([[10, 5], [-2, 9], [4, 20]]), {
		minX: -2, minY: 5, maxX: 10, maxY: 20, width: 12, height: 15,
	});
	const withoutImage = removeCanvasMediaReference(document, 'image', uuid(9));
	assert.equal(withoutImage.elements.length, 1);
	assert.equal(withoutImage.elements[0].type, 'freedraw');
	assert.equal(removeCanvasMediaReference(document, 'audio', uuid(8)), document);
});

test('browser notes create and persist canvas notes with media references', async t => {
	const data = storageHarness(t);
	browserNotes.setNotesVaultId('vault-a');
	const created = await browserNotes.createNote('Board', 'canvas');
	assert.equal(created.document.format, 'omega-canvas');
	assert.deepEqual(created.document.elements, []);

	const imageId = uuid(2);
	const audioId = uuid(3);
	const videoId = uuid(4);
	const saved = {
		...created,
		document: {
			...created.document,
			elements: [
				sampleElement({ id: uuid(1), type: 'text', text: 'Nota no canvas' }),
				sampleElement({ id: uuid(2), type: 'image', imageId, width: 120, height: 80 }),
				sampleElement({ id: uuid(3), type: 'audio', audioId, extension: 'mp3', width: 340, height: 54 }),
				sampleElement({ id: uuid(4), type: 'video', videoId, extension: 'mp4', width: 360, height: 203 }),
			],
		},
	};
	await browserNotes.saveNote(saved);
	const loaded = await browserNotes.getNote('vault-a', created.id);
	assert.equal(loaded.document.format, 'omega-canvas');
	assert.equal(loaded.document.elements.length, 4);
	const media = await browserNotes.listNoteMedia();
	assert.equal(media.length, 3);
	const textSummary = summarizeNote(loaded);
	assert.equal(textSummary.hasText, true);
	assert.ok(data.has(`omega-notes.notes.v1:vault-a`));

	const updated = await browserNotes.renameNote(created.id, 'Novo título');
	assert.equal(updated.some(note => note.id === created.id && note.title === 'Novo título'), true);
});

test('desktop notes repository sends the selected kind when creating a note', async t => {
	const previousWindow = globalThis.window;
	const calls = [];
	globalThis.window = {
		omegaDesktop: mockDesktop(async (command, args) => {
			calls.push({ command, args });
			return { id: uuid(1), title: args.noteTitle, updatedAt: 1, document: createEmptyCanvasDocument() };
		}),
	};
	t.after(() => {
		if (previousWindow === undefined) delete globalThis.window;
		else globalThis.window = previousWindow;
	});
	const desktopNotes = await import('../../src/entities/note/api/desktop-notes.repository.ts');
	await desktopNotes.createNote('Board', 'canvas');
	assert.deepEqual(calls[0], { command: 'create_note', args: { noteTitle: 'Board', kind: 'canvas' } });
});

test('note creation dialog and navigation expose the Note and Canvas choice', async () => {
	const [dialog, navigation, styles, app] = await Promise.all([
		source('../../src/app/ui/note-name-dialog/index.tsx'),
		source('../../src/app/model/note-navigation.controller.ts'),
		source('../../src/app/ui/note-name-dialog/style.css.ts'),
		source('../../src/app/index.tsx'),
	]);
	assert.match(dialog, /noteKindNote/);
	assert.match(dialog, /noteKindCanvas/);
	assert.match(dialog, /onKindChange/);
	assert.match(styles, /kindOptions/);
	assert.match(navigation, /nameDialogKind/);
	assert.match(navigation, /notes\.create\(title, nameDialogKind\(\)\)/);
	assert.match(app, /onKindChange=\{app\.navigation\.setNameDialogKind\}/);
});

test('note editor renders the canvas editor for canvas documents and keeps text notes unchanged', async () => {
	const [editor, note] = await Promise.all([
		source('../../src/pages/notes/ui/note-editor/index.tsx'),
		source('../../src/pages/notes/ui/note/index.tsx'),
	]);
	assert.match(editor, /import\("@\/features\/manage-canvas-note\/ui\/canvas-note-editor"\)/);
	assert.match(editor, /isCanvas\(\)/);
	assert.match(editor, /CanvasNoteEditor/);
	assert.match(editor, /NoteCanvasEditor/);
	assert.match(note, /CustomScrollArea/);
	assert.match(note, /omega-canvas/);
});

test('canvas media identities stay stable while editing and canvas editor remounts per note', async () => {
	const [editor, canvasIndex, mediaNode, engine] = await Promise.all([
		source('../../src/pages/notes/ui/note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(editor, /<Show when=\{props\.note\.id\} keyed>/);
	assert.match(canvasIndex, /<Index each=\{mediaElements\(\)\}>/);
	assert.match(canvasIndex, /updateElements\(new Map\(\[\[id, \{ height \}\]\]\), false\)/);
	assert.match(canvasIndex, /updateElements\(new Map\(\[\[id, \{ volume \}\]\]\), false\)/);
	assert.match(engine, /shouldOverdrawWholeArea: true/);
	assert.match(engine, /const ZOOM_STEP = 0.1/);
	assert.match(engine, /const ZOOM_ANIMATION_MS = 180/);
	assert.match(engine, /zoomByStep\(direction: 1 \| -1, screenX\?: number, screenY\?: number\)/);
	assert.match(engine, /requestAnimationFrame\(tick\)/);
	assert.match(engine, /prefers-reduced-motion: reduce/);
	assert.match(engine, /if \(mouseButton === 2\) return;\s*this\.completeZoomAnimation\(\);/);
	assert.match(engine, /const box = \{\s*x: this\.marqueeRect\.x\(\),\s*y: this\.marqueeRect\.y\(\),\s*width: this\.marqueeRect\.width\(\),\s*height: this\.marqueeRect\.height\(\),\s*\};/);
	assert.match(canvasIndex, /engine\?\.zoomByStep\(-1\)/);
	assert.match(canvasIndex, /engine\?\.zoomByStep\(1\)/);
	assert.match(canvasIndex, /Math\.round\(zoom\(\) \* 10\) \* 10/);

	assert.match(mediaNode, /const elementType = createMemo\(\(\) => props\.element\.type\)/);
	assert.match(mediaNode, /const sourceKey = createMemo\(\(\) => \{/);
	assert.match(engine, /updateElements\(patches: ReadonlyMap<string, Partial<CanvasElement>>, recordHistory = true\)/);
});

test('canvas text formatting toolbar, schema, and engine rendering stay aligned', async () => {
	const [editor, engine, icons, schema, style, pt, en] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/icons.tsx'),
		source('../../src/entities/note/model/canvas-document.ts'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
		source('../../lang/pt-br.json').then(JSON.parse),
		source('../../lang/en.json').then(JSON.parse),
	]);
	assert.match(editor, /TEXT_FORMATS/);
	assert.match(editor, /toggleTextFormat/);
	assert.match(editor, /textFormatActive/);
	assert.match(editor, /key === "b" \? "bold" : key === "i" \? "italic" : key === "u" \? "underline" : null/);
	assert.match(editor, /request\(\)\.bold \? 700 : 400/);
	assert.match(editor, /request\(\)\.italic \? "italic" : "normal"/);
	assert.match(editor, /styles\.textFormatGroupOpen/);
	assert.match(editor, /inert=\{!textControlsActive\(\)\}/);
	assert.doesNotMatch(editor, /event\.key === "Enter"[\s\S]{0,100}commitTextEditor/);
	assert.doesNotMatch(editor, /event\.key === "Escape"[\s\S]{0,160}setTextEdit\(null\)/);
	assert.match(editor, /if \(event\.key === "Enter"\) \{\s*event\.stopPropagation\(\);/);
	assert.match(editor, /textFontSize/);
	assert.match(editor, /setTextFontSize/);
	assert.match(editor, /FontSizeMenu/);
	assert.match(editor, /FONT_SIZE_OPTIONS/);
	assert.match(editor, /canvasFontSize/);
	assert.match(style, /const textFormatGroupWidth = 220/);
	assert.match(style, /fontSizePopover/);
	assert.match(style, /width 220ms \$\{textFormatEase\}/);
	assert.match(style, /"\(prefers-reduced-motion: reduce\)": \{ transition: "none" \}/);
	assert.match(icons, /BoldIcon/);
	assert.match(icons, /ItalicIcon/);
	assert.match(icons, /UnderlineIcon/);
	assert.match(icons, /StrikeIcon/);
	assert.match(engine, /const TEXT_ONLY_PATCH_KEYS = \["fontSize", "bold", "italic", "underline", "strike"\]/);
	assert.match(engine, /fontStyle: textFontStyle\(element\)/);
	assert.match(engine, /textDecoration: textDecoration\(element\)/);
	assert.match(engine, /\.\.\.\(bold \? \{ bold: true \} : \{\}\)/);
	assert.match(engine, /measureTextLayout/);
	assert.match(engine, /layoutTextBox/);
	assert.match(engine, /const flowHeight = widthChanged && !heightScaled/);
	assert.match(engine, /textBox: true/);
	assert.doesNotMatch(engine, /scaledFont/);
	assert.match(schema, /for \(const key of \["bold", "italic", "underline", "strike"\] as const\)/);
	assert.equal(pt.underline, 'Sublinhado');
	assert.equal(en.underline, 'Underline');
	assert.equal(pt.canvasFontSize, 'Tamanho da fonte');
	assert.equal(en.canvasFontSize, 'Font size');
	assert.equal(Object.keys(pt).length, Object.keys(en).length);
});

test('the text tool can select, drag, resize, and double-click edit existing texts', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /const activeToolType = this\.toolElementType\(this\.tool\);/);
	assert.match(engine, /if \(this\.tool !== "select" && activeToolType !== currentElement\?\.type\) return;/);
	assert.match(engine, /const TOOL_ELEMENT_TYPE: Partial<Record<CanvasTool, CanvasElement\["type"\]>> = \{/);
	assert.match(engine, /const targetType = this\.toolElementType\(tool\);/);
	assert.match(engine, /registerTransformerTextClick\(event\.target\)/);
	assert.match(engine, /finishPendingTextClick\(\)/);
	assert.match(engine, /private requestTextEdit\(element: CanvasElement\): void/);
	assert.match(engine, /node\.on\("dragstart", \(\) => \{\s*this\.pendingTextClick = null;/);
	assert.match(engine, /if \(this\.tool === "text"\) \{\s*if \(this\.isTransformerTarget\(event\.target\)\) \{/);
});

test('canvas text editing keeps trailing line breaks and grows the box height', async () => {
	const [editor, engine] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(engine, /const text = rawText\.slice\(0, CANVAS_MAX_TEXT_LENGTH\);/);
	assert.doesNotMatch(engine, /rawText\.trimEnd\(\)/);
	assert.match(engine, /previousContentHeight/);
	assert.match(engine, /existing\.height \+ \(nextContentHeight - previousContentHeight\)/);
	assert.match(editor, /const nextRequest = withTextElementDimensions/);
	assert.match(editor, /nextRequest\.height !== current\.height/);
	assert.match(engine, /rotation: element\.rotation \?\? 0/);
	assert.match(editor, /transform: request\(\)\.rotation \? `rotate\(\$\{request\(\)\.rotation\}deg\)` : undefined/);
	assert.match(editor, /request\(\)\.worldX \* camera\(\)\.zoom \+ camera\(\)\.x/);
	assert.match(editor, /"overflow-wrap": request\(\)\.textBox \? "break-word" : undefined/);
});

test('canvas text paste respects the persisted text limit before measuring or saving', async () => {
	const [editor, engine, schema] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/entities/note/model/canvas-document.ts'),
	]);
	assert.match(schema, /CANVAS_MAX_TEXT_LENGTH = 4000/);
	assert.match(schema, /raw\.text\.length > CANVAS_MAX_TEXT_LENGTH/);
	assert.match(editor, /maxLength=\{CANVAS_MAX_TEXT_LENGTH\}/);
	assert.match(editor, /const nextLength = textarea\.value\.length - \(textarea\.selectionEnd - textarea\.selectionStart\) \+ pastedText\.length/);
	assert.match(editor, /if \(nextLength <= CANVAS_MAX_TEXT_LENGTH\) return;\s*event\.preventDefault\(\);\s*reportTextLimitError\(\);/);
	assert.match(editor, /value = value\.slice\(0, CANVAS_MAX_TEXT_LENGTH\)/);
	assert.match(engine, /const text = rawText\.slice\(0, CANVAS_MAX_TEXT_LENGTH\)/);
});

test('long canvas text auto-wraps into a balanced box and manual resizing disables auto-fit', async () => {
	const [engine, schema] = await Promise.all([
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/entities/note/model/canvas-document.ts'),
	]);
	assert.match(engine, /AUTO_TEXT_BOX_TRIGGER_WIDTH = 360/);
	assert.match(engine, /AUTO_TEXT_BOX_MIN_WIDTH = 280/);
	assert.match(engine, /AUTO_TEXT_BOX_MAX_WIDTH = 720/);
	assert.match(engine, /Math\.sqrt\(bounds\.width \* bounds\.height\)/);
	assert.match(engine, /existing\.autoTextBox === true/);
	assert.match(engine, /\.\.\.\(autoBoxed \? \{ autoTextBox: true \} : \{\}\)/);
	assert.match(engine, /autoTextBox: false/);
	assert.match(schema, /autoTextBox\?: boolean/);
	assert.match(schema, /raw\.autoTextBox && !element\.textBox/);
});

test('text formatting while editing refreshes box dimensions and textarea size', async () => {
	const [editor, engine] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(editor, /withTextElementDimensions/);
	assert.match(editor, /setTextEdit\(withTextElementDimensions\(request\)\)/);
	assert.match(editor, /setTextEdit\(withTextElementDimensions\(\{ \.\.\.current, fontSize: next \}\)\)/);
	assert.match(engine, /previousContentHeight/);
	assert.match(engine, /element\.height \+ \(nextContentHeight - previousContentHeight\)/);
});

test('text formatting controls keep the text editor open while editing', async () => {
	const editor = await source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx');
	assert.match(editor, /data-omega-text-format=""/);
	assert.match(editor, /event\.target\.closest\("\[data-omega-text-format\]"\s*\)\) return;/);
	assert.match(editor, /if \(next instanceof Element && next\.closest\("\[data-omega-text-format\]"\s*\)\) return;/);
	assert.match(editor, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/);
});

test('retyping after clearing a text keeps its box size and formatting', async () => {
	const [editor, engine] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(engine, /textStyle\?: \{/);
	assert.match(engine, /const bold = textStyle\?\.bold \?\? this\.style\.bold/);
	assert.match(engine, /\.\.\.\(boxed \? \{ textBox: true \} : \{\}\)/);
	assert.match(editor, /!textEditRecorded,\s*current,/);
});

test('clicking away with the text tool clears the previous text selection', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /private isTransformerTarget\(target: unknown\): boolean/);
	assert.match(engine, /if \(this\.isTransformerTarget\(event\.target\)\) \{\s*if \(this\.isTransformerBack\(event\.target\) && !event\.evt\.shiftKey\) \{[\s\S]*?this\.textPointerDown = null;/);
	assert.match(engine, /if \(!event\.evt\.shiftKey\) this\.clearSelection\(\);/);
	assert.match(engine, /if \(existing\?\.type === "text" && !existing\.locked\)/);
});

test('holding Shift while resizing canvas text scales font size; normal resize preserves it', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /this\.transformer\.on\("transform", \(event\) => \{/);
	assert.match(engine, /if \(event\.evt\.shiftKey\) \{[\s\S]*?const fontScale = Math\.max\(scaleX, scaleY\);[\s\S]*?textNode\.fontSize\(roundTenth\(clamp\(textNode\.fontSize\(\) \* fontScale, 8, 128\)\)\);/);
	assert.match(engine, /fontSize: nextFontSize/);
});

test('text box resizing is clamped and never flips through negative dimensions', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /private hasSelectedTextNode\(\): boolean/);
	assert.match(engine, /if \(this\.hasSelectedTextNode\(\)\) \{\s*if \(newBox\.width < MIN_TEXT_BOX_WIDTH \|\| newBox\.height < MIN_TEXT_BOX_HEIGHT\) return oldBox;/);
	assert.match(engine, /if \(rawScaleX <= 0 \|\| rawScaleY <= 0\) continue;/);
});

test('marquee selection uses a two-tone dashed outline visible on light and dark backgrounds', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /private marqueeBackdrop: Rect;/);
	assert.match(engine, /stroke: "#0b0b0c"/);
	assert.match(engine, /stroke: "#f5f5f5"/);
	assert.ok((engine.match(/dash: \[5, 5\]/g) ?? []).length >= 2);
	assert.match(engine, /dashOffset: 5/);
	assert.match(engine, /private setMarqueeBox\(x: number, y: number, width: number, height: number, visible\?: boolean\): void/);
});

test('selection transformer uses an Excalidraw-style lavender outline and circular rotation handle', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /const SELECTION_COLOR = "#e7e7e8"/);
	assert.match(engine, /anchorStroke: SELECTION_COLOR/);
	assert.match(engine, /borderStroke: SELECTION_COLOR/);
	assert.match(engine, /borderDash: \[\]/);
	assert.match(engine, /rotateLineVisible: false/);
	assert.match(engine, /anchorStyleFunc: \(anchor\) => \{/);
	assert.match(engine, /anchor\.hasName\("rotater"\)/);
	assert.match(engine, /cornerRadius: SELECTION_ANCHOR_SIZE \/ 2/);
});

test('font size control is an upward preset dropdown with default 16', async () => {
	const [menu, types, editor, style] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/font-size-menu.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-types.ts'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
	]);
	assert.match(types, /CANVAS_DEFAULT_FONT_SIZE = 16/);
	assert.match(editor, /const FONT_SIZE_OPTIONS = \[12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 96\]/);
	assert.match(menu, /const top = Math\.max\(8, rect\.top - popoverHeight\(\) - 6\)/);
	assert.match(menu, /role="listbox"/);
	assert.match(menu, /role="option"/);
	assert.match(menu, /data-omega-text-format=""/);
	assert.match(style, /fontSizeTrigger/);
	assert.match(style, /fontSizePopover/);
});

test('canvas line tool renders exactly one clean stroke instead of a rough double stroke', () => {
	let strokeCount = 0;
	const commands = [];
	const nativeContext = {
		save() {},
		restore() {},
		beginPath() {},
		setLineDash() {},
		moveTo: (x, y) => commands.push(['moveTo', x, y]),
		lineTo: (x, y) => commands.push(['lineTo', x, y]),
		stroke: () => { strokeCount += 1; },
	};
	renderCanvasElementScene({ _context: nativeContext }, sampleElement({
		type: 'line',
		points: [[2, 4], [90, 120]],
		strokeStyle: 'solid',
	}));
	assert.equal(strokeCount, 1);
	assert.deepEqual(commands, [['moveTo', 2, 4], ['lineTo', 90, 120]]);
});

test('arrows support editable quadratic curves persisted as three points', async () => {
	const [engine, renderer] = await Promise.all([
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/features/manage-canvas-note/model/rough-renderer.ts'),
	]);
	assert.match(engine, /private curveHandle: Circle;/);
	assert.match(engine, /private arrowStartHandle: Circle;/);
	assert.match(engine, /private arrowEndHandle: Circle;/);
	assert.match(engine, /private curveEditableArrow\(\): CanvasElement \| undefined/);
	assert.match(engine, /private normalizeArrowPoints\(element: CanvasElement\): CanvasElement/);
	assert.match(engine, /bind\(this\.arrowStartHandle, "start"\)/);
	assert.match(engine, /bind\(this\.curveHandle, "control"\)/);
	assert.match(engine, /bind\(this\.arrowEndHandle, "end"\)/);
	assert.match(engine, /if \(drag\.kind === "start"\)/);
	assert.match(engine, /const nextArrow: CanvasElement = \{ \.\.\.element, points: nextPoints \};/);
	assert.match(engine, /this\.transformer\.forceUpdate\(\);\s*this\.syncArrowHandles\(\);/);
	assert.match(engine, /const computeArrowPointsBounds = \(points: readonly CanvasPoint\[\]\) =>/);
	assert.match(engine, /const bounds = computeArrowPointsBounds\(points\);/);
	assert.match(engine, /const \[minX, maxX\] = curveAxisBounds/);
	assert.match(renderer, /sampleQuadraticCurve/);
	assert.match(renderer, /element\.type === "arrow" && pts\.length === 3/);
	assert.match(renderer, /roughGenerator\.curve/);
	assert.match(renderer, /ctx\.quadraticCurveTo/);
});

test('arrow endpoints bind to shape edges and follow moved shapes', async () => {
	const document = decodeCanvasNoteDocument({
		format: 'omega-canvas',
		elements: [
			sampleElement({ id: uuid(1), type: 'rectangle' }),
			sampleElement({
				id: uuid(2),
				type: 'arrow',
				points: [[0, 60], [120, 0]],
				endBinding: { elementId: uuid(1), anchor: [0.5, 1] },
			}),
		],
	});
	assert.deepEqual(document.elements[1].endBinding, { elementId: uuid(1), anchor: [0.5, 1] });
	const textDocument = decodeCanvasNoteDocument({
		format: 'omega-canvas',
		elements: [
			sampleElement({ id: uuid(1), type: 'text', text: 'Hello', fontSize: 16 }),
			sampleElement({
				id: uuid(2),
				type: 'arrow',
				points: [[0, 0], [60, 0]],
				startBinding: { elementId: uuid(1), anchor: [0, 1] },
			}),
		],
	});
	assert.deepEqual(textDocument.elements[1].startBinding, { elementId: uuid(1), anchor: [0, 1] });
	const cloned = cloneCanvasNoteDocument(document);
	cloned.elements[1].endBinding.anchor[0] = 0.9;
	assert.deepEqual(document.elements[1].endBinding.anchor, [0.5, 1]);
	for (const invalid of [
		{ ...document, elements: [document.elements[1]] },
		{ ...document, elements: [document.elements[0], { ...document.elements[1], endBinding: { elementId: uuid(1), anchor: [1.2, 1] } }] },
		{ ...document, elements: [document.elements[0], { ...document.elements[1], endBinding: { elementId: uuid(2), anchor: [0.5, 1] } }] },
		{ ...document, elements: [{ ...document.elements[0], startBinding: { elementId: uuid(1), anchor: [0.5, 1] } }, document.elements[1]] },
	]) {
		assert.throws(() => decodeCanvasNoteDocument(invalid), /INVALID_CANVAS_DOCUMENT/);
	}

	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /const ARROW_BINDING_SNAP_PX = 16;/);
	assert.match(engine, /const BINDABLE_ELEMENT_TYPES: ReadonlySet<CanvasElement\["type"\]> = new Set\(\[\s*"rectangle",\s*"ellipse",\s*"diamond",\s*"text",/);
	assert.match(engine, /const nearestPointOnBindableBoundary = \(/);
	assert.match(engine, /private findBindableSnapAtPoint\(point: CanvasPoint, excludeId\?: string\): ElementSnap \| null/);
	assert.match(engine, /private bindingWorldPoint\(/);
	assert.match(engine, /private resolveArrowBindings\(/);
	assert.match(engine, /if \(nearest\.distance > threshold\) continue;/);
	assert.match(engine, /if \(element\.type === "rectangle" \|\| element\.type === "text"\) \{/);
	assert.match(engine, /if \(node instanceof Group\) \{\s*const background = node\.findOne<Rect>\("\.text-background"\);/);
	assert.match(engine, /this\.syncBoundArrowsLive\(id\);/);
	assert.match(engine, /if \(endSnap\) nextDraft\.endBinding = endSnap\.binding;/);
	assert.match(engine, /const resolvedElements = this\.resolveArrowBindings\(this\.normalizeTextContainers\(elements\)\);/);
});

test('canvas stage resizes and redraws all layers after window or container size changes', async () => {
	const [engine, style] = await Promise.all([
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
	]);
	assert.match(engine, /window\.addEventListener\("resize", this\.onWindowResize\)/);
	assert.match(engine, /window\.addEventListener\("focus", this\.onWindowFocus\)/);
	assert.match(engine, /window\.visualViewport\?\.addEventListener\("resize", this\.onWindowResize\)/);
	assert.match(engine, /this\.resizeObserver\.observe\(this\.container\.parentElement\)/);
	assert.match(engine, /this\.stage\.size\(\{ width, height \}\);/);
	assert.match(engine, /private redrawLayers\(\): void \{\s*this\.gridLayer\.batchDraw\(\);\s*this\.sceneLayer\.batchDraw\(\);\s*this\.overlayLayer\.batchDraw\(\);\s*\}/);
	assert.match(engine, /private onWindowFocus = \(\): void => \{[\s\S]*?this\.handleResize\(\);\s*this\.redrawLayers\(\);/);
	assert.match(engine, /private startResizePoll\(\): void \{[\s\S]*?this\.resizePoll = setInterval\(\(\) => \{[\s\S]*?this\.handleResize\(\);[\s\S]*?\}, 500\);/);
	assert.match(engine, /private stopResizePoll\(\): void \{[\s\S]*?clearInterval\(this\.resizePoll\);[\s\S]*?this\.resizePoll = null;/);
	assert.match(engine, /private onDocumentVisibilityChange = \(\): void => \{[\s\S]*?this\.stopResizePoll\(\);[\s\S]*?this\.startResizePoll\(\);\s*this\.handleResize\(\);\s*this\.redrawLayers\(\);/);
	assert.match(engine, /private scheduleResize\(\): void \{\s*if \(this\.destroyed\) return;\s*this\.handleResize\(\);/);
	assert.match(engine, /const changed = width !== this\.stage\.width\(\) \|\| height !== this\.stage\.height\(\);/);
	assert.match(engine, /this\.handleResize\(\);\s*const pointer = this\.stage\.getPointerPosition\(\);/);
	assert.match(style, /height: "100%",[\s\S]*?stageWrap: style\(\{[\s\S]*?height: "100%",/);
});

test('canvas scene z-order ignores DOM media entries when computing Konva zIndex', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /let sceneIndex = 0;/);
	assert.match(engine, /existing\.zIndex\(sceneIndex\);/);
	assert.match(engine, /group\.zIndex\(sceneIndex\);/);
	assert.match(engine, /shape\.zIndex\(sceneIndex\);/);
	assert.doesNotMatch(engine, /\.zIndex\(index\);/);
	assert.match(engine, /sceneIndex \+= 1;\s*continue;/);
});

test('the arrow tool can select, drag, resize, and curve existing arrows', async () => {
	const engine = await source('../../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /if \(activeToolType && element\?\.type !== activeToolType && id !== this\.editingTextId\) continue;/);
	assert.match(engine, /this\.toolElementType\(this\.tool\) !== "arrow"/);
	assert.match(engine, /if \(this\.isTransformerTarget\(event\.target\)\) \{\s*if \(this\.isTransformerBack\(event\.target\) && !event\.evt\.shiftKey\)/);
	assert.match(engine, /rectangle: "rectangle",\s*ellipse: "ellipse",\s*diamond: "diamond",\s*line: "line",\s*freedraw: "freedraw"/);
});

test('lock and unlock tool sits next to the eraser and sweeps objects like the eraser', async () => {
	const [editor, engine, icons, types, pt, en] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/icons.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-types.ts'),
		source('../../lang/pt-br.json').then(JSON.parse),
		source('../../lang/en.json').then(JSON.parse),
	]);
	assert.match(types, /\| "eraser"\n\t\| "lock"\n\t\| "unlock";/);
	assert.match(editor, /const LOCK_TOOLS: readonly \{ id: CanvasLockTool; labelKey: TranslationKey; key: string \}\[\] = \[/);
	assert.match(editor, /\{ id: "lock", labelKey: "canvasContextLock", key: "K" \}/);
	assert.match(editor, /\{ id: "unlock", labelKey: "canvasContextUnlock", key: "U" \}/);
	assert.match(editor, /const \[lockPanelOpen, setLockPanelOpen\] = createSignal\(false\);/);
	assert.match(editor, /class=\{styles\.subbar\}/);
	assert.match(editor, /aria-label=\{props\.t\("canvasToolLock"\)\}/);
	assert.match(editor, /onClick=\{\(\) => \{\s*if \(lockPanelOpen\(\)\) \{\s*setLockPanelOpen\(false\);\s*return;\s*\}\s*selectTool\(lockTool\(\)\);\s*setLockPanelOpen\(true\);/);
	assert.match(editor, /!isLockTool\(activeTool\(\)\)/);
	assert.match(icons, /case "lock":/);
	assert.match(icons, /case "unlock":/);
	assert.match(engine, /private isLockSweeping = false;/);
	assert.match(engine, /private startLockSweep\(lock: boolean, pointer: CanvasPoint \| null\): void/);
	assert.match(engine, /private sweepLockAt\(screenX: number, screenY: number\): void/);
	assert.match(engine, /private markLockTarget\(id: string\): void \{[\s\S]*?node\.opacity\(\(element\.opacity \/ 100\) \* 0\.35\);/);
	assert.match(engine, /this\.callbacks\.onLockPreviewChange\?\.\(\[\.\.\.this\.pendingLockIds\]\);/);
	assert.match(engine, /if \(ids\.length > 0\) this\.callbacks\.onLockPreviewChange\?\.\(\[\]\);/);
	assert.match(editor, /onLockPreviewChange: \(ids\) => setLockPreviewIds\(ids\)/);
	assert.match(editor, /previewed=\{lockPreviewIds\(\)\.includes\(element\(\)\.id\)\}/);
	const mediaNode = await source('../../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx');
	assert.match(mediaNode, /opacity: \(props\.element\.opacity \/ 100\) \* \(props\.previewed \? 0\.35 : 1\)/);
	assert.match(engine, /private finishLockSweep\(\): void/);
	assert.match(engine, /this\.setElementsLocked\(ids, mode === "lock"\);/);
	assert.match(engine, /if \(this\.tool === "lock" \|\| this\.tool === "unlock"\)/);
	assert.match(engine, /k: "lock",\s*u: "unlock"/);
	assert.equal(pt.canvasToolLock, 'Bloquear/Desbloquear');
	assert.equal(en.canvasToolLock, 'Lock/Unlock');
});

test('opening the canvas context menu keeps the active drawing tool and ignores selection overlays', async () => {
	const [editor, engine] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(editor, /const openContextMenu = \(elementId: string \| null, clientX: number, clientY: number\) => \{/);
	assert.doesNotMatch(editor, /if \(activeTool\(\) !== "select"\) selectTool\("select"\);/);
	assert.match(engine, /hitElementAtClientPoint\(clientX: number, clientY: number, includeSelectedBounds = false\): string \| null \{[\s\S]*?const hit = this\.sceneLayer\.getIntersection\(point\);/);
	assert.match(editor, /const sceneId = engine\?\.hitElementAtClientPoint\(clientX, clientY, true\) \?\? null;/);
	assert.match(editor, /engine\?\.deleteElements\(contextMenu\(\)\?\.targetIds \?\? \[\], true\);/);
	assert.match(editor, /engine\?\.moveSelectedLayer\(direction, contextMenu\(\)\?\.targetIds \?\? \[\], true\);/);
	assert.match(editor, /const resolveContextTargetId = \(fallbackId: string \| null, clientX: number, clientY: number\): string \| null => \{[\s\S]*?const sceneId = engine\?\.hitElementAtClientPoint\(clientX, clientY, true\) \?\? null;\s*return sceneId \?\? hitMediaAtClientPoint\(clientX, clientY\) \?\? fallbackId;/);
	assert.match(editor, /const resolvedId = resolveContextTargetId\(elementId, clientX, clientY\);/);
	assert.match(engine, /deleteElements\(ids: readonly string\[\], allowLocked = false\): void/);
	assert.match(engine, /moveSelectedLayer\(direction: 1 \| -1, ids\?: readonly string\[\], allowLocked = false\): void/);
	assert.doesNotMatch(editor, /disabled=\{!editable\(\) \|\| contextMenuAllLocked\(\)\}/);
});

test('text and shapes can be paired from their context menus and remain linked', async () => {
	const [editor, engine, schema, pt, en] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/entities/note/model/canvas-document.ts'),
		source('../../lang/pt-br.json').then(JSON.parse),
		source('../../lang/en.json').then(JSON.parse),
	]);
	assert.match(editor, /canvasContextAddShape/);
	assert.match(editor, /canvasContextAddText/);
	assert.match(editor, /anchorId: resolvedId/);
	assert.match(engine, /addShapeToText\(textId: string\): boolean/);
	assert.match(engine, /addTextToShape\(shapeId: string\): void/);
	assert.match(engine, /containerId: shapeId/);
	assert.match(engine, /textAlign: "center"/);
	assert.match(engine, /align: element\.textAlign \?\? "left"/);
	assert.match(editor, /"text-align": request\(\)\.textAlign \?\? "left"/);
	assert.match(engine, /private linkedElementIds\(id: string/);
	assert.match(engine, /this\.nodeMap\.get\(linkedId\)\?\.position/);
	assert.match(engine, /this\.expandLinkedElementIds\(\[\.\.\.this\.selectedIds\]\)/);
	assert.match(schema, /containerId\?: string/);
	assert.equal(pt.canvasContextAddShape, 'Adicionar forma');
	assert.equal(pt.canvasContextAddText, 'Adicionar texto');
	assert.equal(en.canvasContextAddShape, 'Add shape');
	assert.equal(en.canvasContextAddText, 'Add text');
	assert.equal(Object.keys(pt).length, Object.keys(en).length);
});

test('shape tools share one toolbar subbar following the existing note toolbar subbar pattern', async () => {
	const [editor, style, sharedToolbarStyle, noteToolbarStyle, pt, en] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
		source('../../src/shared/ui/toolbar/style.css.ts'),
		source('../../src/pages/notes/ui/note-editing-toolbar/style.css.ts'),
		source('../../lang/pt-br.json').then(JSON.parse),
		source('../../lang/en.json').then(JSON.parse),
	]);
	assert.match(editor, /SHAPE_TOOLS/);
	assert.match(editor, /isShapeTool/);
	assert.match(editor, /const \[shapePanelOpen, setShapePanelOpen\] = createSignal\(false\);/);
	assert.match(editor, /const shapePanel = createPresence\(\(\) => shapePanelOpen\(\) && editable\(\), 220\);/);
	assert.match(editor, /class=\{styles\.subbar\}/);
	assert.match(editor, /style=\{\{ left: `\$\{shapeSubbarLeft\(\)\}px` \}\}/);
	assert.match(editor, /const updateShapeSubbarLeft = \(\) => \{/);
	assert.match(editor, /aria-label=\{props\.t\("canvasToolShapes"\)\}/);
	assert.match(editor, /selectTool\(shapeTool\(\)\);\s*setShapePanelOpen\(true\);/);
	assert.match(editor, /onPanStart: \(\) => \{\s*setShapePanelOpen\(false\);\s*setLockPanelOpen\(false\);\s*\}/);
	assert.doesNotMatch(editor, /ShapeMenu|shape-menu/);
	assert.match(style, /subbar: toolbarStyles\.subbar/);
	assert.doesNotMatch(style, /shapePopover|shapeOption|shapeTrigger/);
	assert.match(sharedToolbarStyle, /subbar: style\(\{[\s\S]*?bottom: "calc\(100% \+ 8px\)",[\s\S]*?backgroundColor: "var\(--surface-search\)",[\s\S]*?borderRadius: 6,/);
	assert.match(noteToolbarStyle, /subbar: toolbarStyles\.subbar/);
	assert.match(editor, /role="toolbar"[\s\S]*?aria-label=\{props\.t\("canvasToolShapes"\)\}/);
	assert.equal(pt.canvasToolShapes, 'Formas');
	assert.equal(en.canvasToolShapes, 'Shapes');
	assert.equal(Object.keys(pt).length, Object.keys(en).length);
});

test('overlapping elements cycle on repeated clicks within the active tool category', async () => {
	const [engine, editor, mediaNode] = await Promise.all([
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
	]);
	assert.match(engine, /const SELECTION_CYCLE_DISTANCE_PX = 6;/);
	assert.match(engine, /private selectionCycle: \{/);
	assert.match(engine, /private selectionCandidatesAtClientPoint\(clientX: number, clientY: number\): string\[\]/);
	assert.match(engine, /return \[\.\.\.canvasCandidates, \.\.\.mediaCandidates\];/);
	assert.match(engine, /if \(this\.tool === "select"\) return true;/);
	assert.match(engine, /const activeToolType = this\.toolElementType\(this\.tool\);\s*return activeToolType !== undefined && element\.type === activeToolType;/);
	assert.match(engine, /private advanceSelectionCycle\(clientX: number, clientY: number\): void/);
	assert.match(engine, /const nextId = index >= 0 \? candidates\[\(index \+ 1\) % candidates\.length\] : candidates\[0\];/);
	assert.match(engine, /private scheduleSelectionClickFromTransformer\(clientX: number, clientY: number\): void/);
	assert.match(engine, /mode: samePoint && cycle\?\.selectedId === selectedId \? "advance" : "base"/);
	assert.match(engine, /const isTextDoubleClick = currentElement\?\.type === "text"/);
	assert.match(engine, /this\.finishPendingSelectionAdvance\(\);/);
	assert.match(engine, /selectAtClientPoint\(id: string, additive: boolean, clientX: number, clientY: number\): string \| null/);
	assert.match(engine, /if \(element\.type === "line" \|\| element\.type === "arrow" \|\| element\.type === "freedraw"\)/);
	assert.match(engine, /if \(element\.type === "image" \|\| element\.type === "audio" \|\| element\.type === "video"\)/);
	assert.match(engine, /Math\.hypot\(clientX - cycle\.clientX, clientY - cycle\.clientY\) > SELECTION_CYCLE_DISTANCE_PX/);
	assert.match(editor, /engine\?\.selectAtClientPoint\(id, additive, clientX, clientY\)/);
	assert.match(mediaNode, /onSelect: \(id: string, additive: boolean, clientX\?: number, clientY\?: number\) => string \| null \| void;/);
	assert.match(mediaNode, /beginInteraction\(event, "move", undefined, true\)/);
	assert.doesNotMatch(mediaNode, /wasSingleSelected/);
});

test('locked audio and video keep player controls interactive without movement or resize', async () => {
	const [mediaNode, style] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
	]);
	assert.match(mediaNode, /const lockedPlayerControls = \(\) => props\.locked && props\.interactive && \(props\.element\.type === "audio" \|\| props\.element\.type === "video"\);/);
	assert.equal((mediaNode.match(/<div class=\{cx\(styles\.mediaPlayer, lockedPlayerControls\(\) && styles\.mediaPlayerLockedControls\)\}>/g) || []).length, 2);
	assert.match(style, /globalStyle\(`\$\{styles\.mediaPlayerLockedControls\} button, \$\{styles\.mediaPlayerLockedControls\} input`, \{ pointerEvents: "auto" \}\);/);
	assert.match(mediaNode, /const canInteract = \(\) => props\.editable && props\.tool === "select" && !props\.locked;/);
	assert.match(mediaNode, /<Show when=\{props\.showActions && !props\.locked && props\.editable && props\.tool === "select"\}>/);
});

test('audio and video use image-style selection handles without the old move grip', async () => {
	const [mediaNode, style] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
	]);
	assert.doesNotMatch(mediaNode, /mediaGrip|canvasMoveMedia/);
	assert.doesNotMatch(style, /mediaGrip:/);
	assert.match(mediaNode, /const RESIZE_HANDLES = \[/);
	assert.match(mediaNode, /type === "audio" \? RESIZE_HANDLES\.filter\(\(handle\) => handle\.key === "w" \|\| handle\.key === "e"\) : RESIZE_HANDLES;/);
	assert.match(mediaNode, /const capturePointerDown = \{ "oncapture:pointerdown": handlePointerDown \};/);
	assert.match(mediaNode, /\{\.\.\.capturePointerDown\}/);
	assert.match(mediaNode, /if \(isInteractiveControlTarget\(event\.target\)\) \{\s*props\.onSelect\(props\.element\.id, event\.shiftKey\);\s*return;\s*\}/);
	assert.match(mediaNode, /if \(props\.hasShapeAtPoint\(event\.clientX, event\.clientY\)\) return;\s*beginInteraction\(event, "move", undefined, true\);/);
	assert.equal((mediaNode.match(/data-omega-media-handle=""/g) || []).length, 2);
	assert.match(mediaNode, /const localDx = dx \* cos \+ dy \* sin;/);
	assert.match(mediaNode, /const width = Math\.max\(180, state\.initial\.width \+ localDx \* sx\);/);
});

test('locked media ignores pointer selection while context menu still targets it', async () => {
	const [editor, mediaNode, engine] = await Promise.all([
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
		source('../../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(mediaNode, /const pointerEnabled = \(\) => props\.interactive && !props\.locked/);
	assert.match(mediaNode, /\[styles\.mediaLocked\]: !pointerEnabled\(\)/);
	assert.match(mediaNode, /"pointer-events": pointerEnabled\(\) \? "auto" : "none"/);
	assert.match(engine, /selectElement\(id: string, additive = false\): void \{[\s\S]*?if \(!this\.canEdit \|\| !element \|\| element\.locked\) return;/);
	assert.match(engine, /if \(!element \|\| element\.locked\) \{[\s\S]*?this\.selectedIds\.delete\(id\)/);
	assert.match(engine, /setElementsLocked\(ids: readonly string\[\], locked: boolean\)/);
	assert.match(engine, /deleteElements\(ids: readonly string\[\], allowLocked = false\): void/);
	assert.match(editor, /const targetIds = locked \? \[resolvedId\] : engine\.getSelectedIds\(\)/);
	assert.match(editor, /engine\?\.setElementsLocked\(targetIds, !contextMenuAllLocked\(\)\)/);
	assert.match(editor, /engine\?\.deleteElements\(contextMenu\(\)\?\.targetIds \?\? \[\], true\)/);
});
