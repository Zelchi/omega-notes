import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
	CANVAS_MAX_POINTS,
	canvasElementMediaSource,
	cloneCanvasNoteDocument,
	computeCanvasPointsBounds,
	createEmptyCanvasDocument,
	decodeCanvasNoteDocument,
	removeCanvasMediaReference,
} from '../src/entities/note/model/canvas-document.ts';
import { documentMediaSources, documentText, documentTextElements, summarizeNote } from '../src/entities/note/index.ts';
import { renameResolvedNoteLinks } from '../src/entities/note/model/note-links.ts';
import * as browserNotes from '../src/entities/note/api/browser-notes.repository.ts';
import { mockDesktop } from './helpers.mjs';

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
			{ id: uuid(2), type: 'text', x: 5, y: 5, text: 'Hello', fontSize: 22, bold: true, italic: true, underline: true, strike: true, textBox: true },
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
	const desktopNotes = await import('../src/entities/note/api/desktop-notes.repository.ts');
	await desktopNotes.createNote('Board', 'canvas');
	assert.deepEqual(calls[0], { command: 'create_note', args: { noteTitle: 'Board', kind: 'canvas' } });
});

test('note creation dialog and navigation expose the Note and Canvas choice', async () => {
	const [dialog, navigation, styles, app] = await Promise.all([
		source('../src/app/ui/note-name-dialog/index.tsx'),
		source('../src/app/model/note-navigation.controller.ts'),
		source('../src/app/ui/note-name-dialog/style.css.ts'),
		source('../src/app/index.tsx'),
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
		source('../src/pages/notes/ui/note-editor/index.tsx'),
		source('../src/pages/notes/ui/note/index.tsx'),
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
		source('../src/pages/notes/ui/note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
		source('../src/features/manage-canvas-note/model/canvas-engine.ts'),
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
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/model/canvas-engine.ts'),
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/icons.tsx'),
		source('../src/entities/note/model/canvas-document.ts'),
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/style.css.ts'),
		source('../lang/pt-br.json').then(JSON.parse),
		source('../lang/en.json').then(JSON.parse),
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
	assert.match(editor, /stepTextFontSize/);
	assert.match(editor, /type="number"/);
	assert.match(editor, /canvasFontSize/);
	assert.match(style, /const textFormatGroupWidth = 254/);
	assert.match(style, /fontSizeInput/);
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
	const engine = await source('../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /const textToolText = this\.tool === "text" && currentElement\?\.type === "text"/);
	assert.match(engine, /this\.tool === "text" && element\?\.type === "text"/);
	assert.match(engine, /this\.tool === "text" && element\.type === "text"/);
	assert.match(engine, /if \(tool === "text"\) \{\s*let changed = false;/);
	assert.match(engine, /registerTransformerTextClick\(event\.target\)/);
	assert.match(engine, /finishPendingTextClick\(\)/);
	assert.match(engine, /private requestTextEdit\(element: CanvasElement\): void/);
	assert.match(engine, /node\.on\("dragstart", \(\) => \{\s*this\.pendingTextClick = null;/);
	assert.match(engine, /if \(this\.tool === "text"\) \{\s*if \(this\.isTransformerTarget\(event\.target\)\) \{/);
});

test('canvas text editing keeps trailing line breaks and grows the box height', async () => {
	const [editor, engine] = await Promise.all([
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(engine, /const text = rawText;/);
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

test('text formatting while editing refreshes box dimensions and textarea size', async () => {
	const [editor, engine] = await Promise.all([
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(editor, /withTextElementDimensions/);
	assert.match(editor, /setTextEdit\(withTextElementDimensions\(request\)\)/);
	assert.match(editor, /setTextEdit\(withTextElementDimensions\(\{ \.\.\.current, fontSize: next \}\)\)/);
	assert.match(engine, /previousContentHeight/);
	assert.match(engine, /element\.height \+ \(nextContentHeight - previousContentHeight\)/);
});

test('text formatting controls keep the text editor open while editing', async () => {
	const editor = await source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx');
	assert.match(editor, /data-omega-text-format=""/);
	assert.match(editor, /event\.target\.closest\("\[data-omega-text-format\]"\s*\)\) return;/);
	assert.match(editor, /if \(next instanceof Element && next\.closest\("\[data-omega-text-format\]"\s*\)\) return;/);
	assert.match(editor, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/);
});

test('retyping after clearing a text keeps its box size and formatting', async () => {
	const [editor, engine] = await Promise.all([
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(engine, /textStyle\?: \{/);
	assert.match(engine, /const bold = textStyle\?\.bold \?\? this\.style\.bold/);
	assert.match(engine, /\.\.\.\(boxed \? \{ textBox: true \} : \{\}\)/);
	assert.match(editor, /!textEditRecorded,\s*current,/);
});

test('clicking away with the text tool clears the previous text selection', async () => {
	const engine = await source('../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /private isTransformerTarget\(target: unknown\): boolean/);
	assert.match(engine, /if \(this\.isTransformerTarget\(event\.target\)\) \{\s*this\.textPointerDown = null;/);
	assert.match(engine, /if \(!event\.evt\.shiftKey\) this\.clearSelection\(\);/);
	assert.match(engine, /if \(existing\?\.type === "text" && !existing\.locked\)/);
});

test('text box resizing is clamped and never flips through negative dimensions', async () => {
	const engine = await source('../src/features/manage-canvas-note/model/canvas-engine.ts');
	assert.match(engine, /private hasSelectedTextNode\(\): boolean/);
	assert.match(engine, /if \(this\.hasSelectedTextNode\(\)\) \{\s*if \(newBox\.width < MIN_TEXT_BOX_WIDTH \|\| newBox\.height < MIN_TEXT_BOX_HEIGHT\) return oldBox;/);
	assert.match(engine, /if \(rawScaleX <= 0 \|\| rawScaleY <= 0\) continue;/);
});

test('locked media ignores pointer selection while context menu still targets it', async () => {
	const [editor, mediaNode, engine] = await Promise.all([
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/index.tsx'),
		source('../src/features/manage-canvas-note/ui/canvas-note-editor/canvas-media-node.tsx'),
		source('../src/features/manage-canvas-note/model/canvas-engine.ts'),
	]);
	assert.match(mediaNode, /const pointerEnabled = \(\) => props\.interactive && !props\.locked/);
	assert.match(mediaNode, /\[styles\.mediaLocked\]: !pointerEnabled\(\)/);
	assert.match(mediaNode, /"pointer-events": pointerEnabled\(\) \? "auto" : "none"/);
	assert.match(engine, /selectElement\(id: string, additive = false\): void \{[\s\S]*?if \(!this\.canEdit \|\| !element \|\| element\.locked\) return;/);
	assert.match(engine, /if \(!element \|\| element\.locked\) \{[\s\S]*?this\.selectedIds\.delete\(id\)/);
	assert.match(engine, /setElementsLocked\(ids: readonly string\[\], locked: boolean\)/);
	assert.match(engine, /deleteElements\(ids: readonly string\[\]\)/);
	assert.match(editor, /const targetIds = locked \? \[elementId\] : engine\.getSelectedIds\(\)/);
	assert.match(editor, /engine\?\.setElementsLocked\(targetIds, !contextMenuAllLocked\(\)\)/);
	assert.match(editor, /engine\?\.deleteElements\(contextMenu\(\)\?\.targetIds \?\? \[\]\)/);
});
