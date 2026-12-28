import { test } from '../support/bun-test.mjs';
import assert from 'node:assert/strict';
import { createRoot, createSignal } from 'solid-js';
import { useNotes } from '../../src/entities/note/model/notes-library.ts';
import { note, noteSummary, deferred, settle, mockDesktop } from '../support/helpers.mjs';

const setup = async (t, onSave) => {
    const initial = [note('a'), note('b')], writes = [];
    const disk = new Map(initial.map(value => [value.id, value]));
    const previous = globalThis.window;
    globalThis.window = { omegaDesktop: mockDesktop(async (command, args) => {
        if (command === 'list_notes') return { notes: initial, issues: [], referenceTitles: {} };
        if (command === 'stream_note_summaries') {
            for (const value of initial) args.onItem.onmessage({ event: 'item', data: noteSummary(value) });
            args.onItem.onmessage({ event: 'complete', data: { issues: [], referenceTitles: {} } });
            return;
        }
        if (command === 'get_note') return initial.find(value => value.id === args.noteId);
        if (command === 'save_note') {
            writes.push({ id: args.noteId, text: args.document.elements[0].text });
            if (onSave) await onSave(args, writes.length);
            const saved = { ...note(args.noteId), title: args.noteTitle, document: args.document };
            disk.set(args.noteId, saved);
            return { note: saved, cleanupIssues: [] };
        }
        throw Error('Unexpected command: ' + command);
    }) };
    let library, setVault;
    createRoot(dispose => {
        t.after(() => { dispose(); if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
        const [vault, updateVault] = createSignal('vault-a'); setVault = updateVault;
        library = useNotes(vault);
    });
    for (let attempt = 0; attempt < 50 && (!library.hasLoadedVault() || library.notes().length !== initial.length); attempt++) await settle();
    assert.equal(library.hasLoadedVault(), true);
    assert.equal(library.notes().length, initial.length);
    await library.loadNote('a');
    const edit = (id, text) => library.updateDocument(id, note(id, text).document);
    return { library, writes, disk, edit, setVault };
};
test('autosave coalesces edits and flush waits for persistence', async t => {
    const f = await setup(t); f.edit('a', 'first'); f.edit('a', 'latest');
    assert.equal(await f.library.flushSave(), true);
    assert.deepEqual(f.writes, [{ id: 'a', text: 'latest' }]);
});
test('removing media globally updates loaded note state without queuing stale data back to disk', async t => {
	const f = await setup(t);
	const targetImage = { id: 'image-element', type: 'image', x: 1, y: 2, width: 30, height: 40, imageId: 'shared-image' };
	const targetAudio = { id: 'audio-element', type: 'audio', x: 1, y: 2, width: 30, height: 40, audioId: 'shared-audio', extension: 'mp3', volume: 1 };
	const targetVideo = { id: 'video-element', type: 'video', x: 1, y: 2, width: 30, height: 40, videoId: 'shared-video', extension: 'mp4' };
	const keepImage = { id: 'other-image-element', type: 'image', x: 5, y: 6, width: 50, height: 60, imageId: 'other-image' };
	const keepAudio = { id: 'other-audio-element', type: 'audio', x: 5, y: 6, width: 50, height: 60, audioId: 'other-audio', extension: 'wav', volume: 0.5 };
	const keepVideo = { id: 'other-video-element', type: 'video', x: 5, y: 6, width: 50, height: 60, videoId: 'other-video', extension: 'webm' };
	f.library.updateDocument('a', note('a', 'keep text', [targetImage, targetImage, targetAudio, targetVideo, keepImage, keepAudio, keepVideo]).document);
	assert.equal(await f.library.flushSave(), true);
	const writesBeforeRemoval = f.writes.length;

	f.library.removeMediaReferences('image', 'shared-image');
	f.library.removeMediaReferences('audio', 'shared-audio');
	f.library.removeMediaReferences('video', 'shared-video');

	const updated = f.library.loadedNotes().find(value => value.id === 'a');
	assert.deepEqual(updated.document.elements.filter(element => element.type === 'image').map(element => element.imageId), ['other-image']);
	assert.deepEqual(updated.document.elements.filter(element => element.type === 'audio').map(element => element.audioId), ['other-audio']);
	assert.deepEqual(updated.document.elements.filter(element => element.type === 'video').map(element => element.videoId), ['other-video']);
	assert.equal(updated.document.elements.find(element => element.type === 'text').text, 'keep text');
	assert.equal(f.writes.length, writesBeforeRemoval);
	assert.equal(await f.library.flushSave(), true);
	assert.equal(f.writes.length, writesBeforeRemoval);
});
test('failed old save cannot overwrite a newer queued save', async t => {
    const first = deferred(), f = await setup(t, (_args, count) => count === 1 ? first.promise : undefined);
    void first.promise.catch(() => undefined);
    const debounce = () => new Promise(resolve => setTimeout(resolve, 510));
    f.edit('a', 'old'); await debounce(); await settle();
    f.edit('a', 'new'); await debounce(); await settle();
    first.reject(Error('simulated write failure')); await settle();
    assert.equal(await f.library.flushSave(), true);
    assert.deepEqual(f.writes.map(write => write.text), ['old', 'new']);
});
test('flush skips a stale snapshot when another note changes during persistence', async t => {
    const first = deferred(), f = await setup(t, (_args, count) => count === 1 ? first.promise : undefined);
    await f.library.loadNote('b');
    f.edit('a', 'a1'); f.edit('b', 'b1'); const flush = f.library.flushSave(); await settle();
    f.edit('b', 'b2'); first.resolve(); assert.equal(await flush, true);
    assert.deepEqual(f.writes, [{ id: 'a', text: 'a1' }, { id: 'b', text: 'b2' }]);
});
test('failed latest save remains retryable', async t => {
    t.mock.method(console, 'error', () => {});
    const f = await setup(t, (_args, count) => { if (count === 1) throw Error('simulated failure'); });
    f.edit('a', 'latest'); assert.equal(await f.library.flushSave(), false); assert.equal(f.library.saveError(), true);
    assert.equal(await f.library.flushSave(), true); assert.equal(f.library.saveError(), false);
    assert.deepEqual(f.writes.map(write => write.text), ['latest', 'latest']);
});
test('unselecting a vault clears its loaded state', async t => {
    const f = await setup(t); assert.equal(f.library.hasLoadedVault(), true);
    f.setVault(undefined); await settle(); assert.equal(f.library.hasLoadedVault(), false); assert.deepEqual(f.library.notes(), []);
});
test('concurrent flush calls share the same operation', async t => {
    const save = deferred(), f = await setup(t, () => save.promise);
    f.edit('a', 'text'); const first = f.library.flushSave(), second = f.library.flushSave();
    assert.equal(first, second); await settle(); assert.equal(f.writes.length, 1);
    save.resolve(); assert.equal(await first, true);
});
test('flush also saves edits received while another write is in flight', async t => {
    const save = deferred(), f = await setup(t, (_args, count) => count === 1 ? save.promise : undefined);
    f.edit('a', 'first'); const flush = f.library.flushSave(); await settle();
    f.edit('a', 'latest'); save.resolve(); assert.equal(await flush, true);
    assert.deepEqual(f.writes.map(write => write.text), ['first', 'latest']);
});
test('successful stale autosaves preserve newer editor changes', async t => {
    const first = deferred(), second = deferred();
    const f = await setup(t, (_args, count) => count === 1 ? first.promise : count === 2 ? second.promise : undefined);
    const debounce = () => new Promise(resolve => setTimeout(resolve, 510));
    const currentText = () => f.library.loadedNotes().find(value => value.id === 'a').document.elements[0].text;

    f.edit('a', 'A'); await debounce(); await settle();
    f.edit('a', 'B'); first.resolve(); await settle();
    assert.equal(currentText(), 'B');

    await debounce(); await settle();
    assert.deepEqual(f.writes.map(write => write.text), ['A', 'B']);
    f.edit('a', 'C'); second.resolve(); await settle();
    assert.equal(currentText(), 'C');

    assert.equal(await f.library.flushSave(), true);
    assert.deepEqual(f.writes.map(write => write.text), ['A', 'B', 'C']);
    assert.equal(currentText(), 'C');
});
test('a save response from a previous vault is not published in the active vault', async t => {
    const save = deferred(), f = await setup(t, () => save.promise);
    f.edit('a', 'previous vault'); const flush = f.library.flushSave(); await settle();

    f.setVault('vault-b'); await settle();
    for (let attempt = 0; attempt < 50 && (!f.library.hasLoadedVault() || f.library.loading()); attempt++) await settle();
    assert.equal(f.library.hasLoadedVault(), true);
    await f.library.loadNote('a');

    save.resolve(); await settle();
    assert.equal(f.library.loadedNotes().find(value => value.id === 'a').document.elements[0].text, '');
    assert.equal(await flush, true);
});

test('link mutation cancelled before the commit does not change memory or disk', async t => {
    const f = await setup(t);
    const current = f.library.loadedNotes().find(value => value.id === 'a');
    const linked = note('a', '[[b]]').document;
    const patch = { operation: 'link', noteId: 'a', title: 'a', expectedDocument: current.document, document: linked, links: [{ id: 'b', title: 'b', reference: '[[b]]', label: 'b' }] };

    await assert.rejects(f.library.applyLinkedMentions(patch, () => false), error => String(error) === 'AI_CANCELLED');

    assert.equal(f.library.loadedNotes().find(value => value.id === 'a').document.elements[0].text, '');
    assert.equal(f.disk.get('a').document.elements[0].text, '');
    assert.deepEqual(f.writes, []);
});

test('cancellation during link persistence waits for the commit and preserves it in memory and on disk', async t => {
    const save = deferred(), f = await setup(t, () => save.promise);
    const current = f.library.loadedNotes().find(value => value.id === 'a');
    const linked = note('a', '[[b]]').document;
    const patch = { operation: 'link', noteId: 'a', title: 'a', expectedDocument: current.document, document: linked, links: [{ id: 'b', title: 'b', reference: '[[b]]', label: 'b' }] };
    let valid = true;
    const applying = f.library.applyLinkedMentions(patch, () => valid);
    await settle();
    assert.equal(f.writes.length, 1);
    assert.equal(f.library.loadedNotes().find(value => value.id === 'a').document.elements[0].text, '[[b]]');

    valid = false;
    save.resolve();
    const undo = await applying;

    assert.equal(typeof undo, 'function');
    assert.equal(f.disk.get('a').document.elements[0].text, '[[b]]');
    assert.equal(f.library.loadedNotes().find(value => value.id === 'a').document.elements[0].text, '[[b]]');
});

test('cancellation after link persistence cannot roll back the committed document', async t => {
    const f = await setup(t);
    const current = f.library.loadedNotes().find(value => value.id === 'a');
    const linked = note('a', '[[b]]').document;
    const patch = { operation: 'link', noteId: 'a', title: 'a', expectedDocument: current.document, document: linked, links: [{ id: 'b', title: 'b', reference: '[[b]]', label: 'b' }] };
    let valid = true;

    const undo = await f.library.applyLinkedMentions(patch, () => valid);
    valid = false;

    assert.equal(typeof undo, 'function');
    assert.equal(f.disk.get('a').document.elements[0].text, '[[b]]');
    assert.equal(f.library.loadedNotes().find(value => value.id === 'a').document.elements[0].text, '[[b]]');
});
