import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Backend } from '../../src/backend.ts';
const directory = dirname(fileURLToPath(import.meta.url));
const executable = process.env.OMEGA_BACKEND || join(directory, '../../../../backend', `omega-core${process.platform === 'win32' ? '.exe' : ''}`);

test('Electron backend allowlist includes PDF and cross-vault media asset deletion commands', async () => {
    const commands = JSON.parse(await readFile(join(directory, '../../../commands.json'), 'utf8'));
    for (const command of [
        'read_pdf_documents', 'import_pdf_document', 'rename_pdf_document',
        'delete_pdf_document', 'save_pdf_progress', 'pdf_document_stream_url',
        'read_pdf_highlights', 'add_pdf_highlight', 'update_pdf_highlight', 'delete_pdf_highlight', 'delete_note_media',
    ]) assert.ok(commands.includes(command), `Missing Electron backend command: ${command}`);
});

test('real Blood backend process preserves vaults, notes, streams, images and errors across RPC', { timeout: 30_000 }, async t => {
    const temp = await mkdtemp(join(tmpdir(), 'omega-electron-test-'));
    const events = [];
    const failures = [];
    const backend = new Backend(executable, ['--documents-dir', temp, '--cache-dir', join(temp, 'cache')], event => events.push(event), error => failures.push(error));
    t.after(async () => { await backend.stop(); await rm(temp, { recursive: true, force: true }); });
    await backend.ready();
    const created = await backend.invoke('create_vault', { name: 'Electron test' });
    const vaultId = created.vaults.at(-1).id;
    await backend.invoke('switch_vault', { vaultId });
    assert.deepEqual(await backend.invoke('read_pdf_documents', { vaultId }), []);
    const pdfSource = join(temp, 'highlight-test.pdf');
    await writeFile(pdfSource, Buffer.from('%PDF-1.7\nfixture'));
    const pdf = await backend.invoke('import_pdf_document', { vaultId, sourcePath: pdfSource, title: 'Highlight test' });
    const highlight = {
        id: randomUUID(), page: 1, text: 'selected text',
        rects: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.04 }],
        color: 'yellow', noteId: null,
    };
    assert.deepEqual(await backend.invoke('add_pdf_highlight', { vaultId, documentId: pdf.id, highlight }), [highlight]);
    assert.deepEqual(await backend.invoke('read_pdf_highlights', { vaultId, documentId: pdf.id }), [highlight]);
    const editedHighlight = { ...highlight, color: 'blue', noteId: randomUUID() };
    assert.deepEqual(await backend.invoke('update_pdf_highlight', { vaultId, documentId: pdf.id, highlight: editedHighlight }), [editedHighlight]);
    assert.deepEqual(await backend.invoke('read_pdf_highlights', { vaultId, documentId: pdf.id }), [editedHighlight]);
    assert.deepEqual(await backend.invoke('delete_pdf_highlight', { vaultId, documentId: pdf.id, highlightId: highlight.id }), []);
    await backend.invoke('delete_pdf_document', { vaultId, documentId: pdf.id });
    const original = await backend.invoke('create_note', { noteTitle: 'First note' });
    const document = structuredClone(original.document);
    document.elements[0].text = 'Saved through Electron IPC';
    const saved = await backend.invoke('save_note', { vaultId, noteId: original.id, noteTitle: original.title, document, expectedNote: { title: original.title, document: original.document } });
    assert.equal(saved.note.document.elements[0].text, 'Saved through Electron IPC');
    const channel = randomUUID();
    await backend.invoke('stream_note_summaries', { vaultId, observerId: randomUUID(), resetObserverSnapshot: true, external: false, operationId: randomUUID(), onItem: { __omegaChannel: channel } });
    const stream = events.filter(event => event.channel === channel).map(event => event.payload);
    assert.equal(stream[0].event, 'item');
    assert.equal(stream[0].data.id, original.id);
    assert.equal(stream.at(-1).event, 'complete');
    const cancelledOperation = randomUUID(), cancelledChannel = randomUUID();
    await backend.invoke('cancel_note_read', { operationId: cancelledOperation });
    await assert.rejects(backend.invoke('stream_note_summaries', {
        vaultId, observerId: randomUUID(), resetObserverSnapshot: true, external: false,
        operationId: cancelledOperation, onItem: { __omegaChannel: cancelledChannel },
    }), /NOTE_READ_CANCELLED/);
    assert.equal(events.some(event => event.channel === cancelledChannel), false);
    const png = Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8r8AAAAASUVORK5CYII=', 'base64'));
    png.push(...new Uint8Array(1));
    const payload = [...png, ...new Uint8Array(512 * 1024)];
    const imageId = await backend.invoke('import_clipboard_image', { bytes: payload });
    const resolvedImagePath = await backend.invoke('resolve_note_image_path', { vaultId, imageId });
    assert.ok(resolvedImagePath.endsWith(`${imageId}.png`));
    await assert.rejects(backend.invoke('resolve_note_image_path', { vaultId: randomUUID(), imageId }), /NOTE_IMAGE_VAULT_CHANGED/);
    await assert.rejects(backend.invoke('resolve_note_image_path', { vaultId, imageId: '../../outside' }), /Identificador de imagem inválido/);
    assert.equal((await stat(resolvedImagePath)).size, payload.length);
    await assert.rejects(backend.invoke('save_note', { vaultId, noteId: original.id, noteTitle: original.title, document: original.document, expectedNote: { title: original.title, document: original.document } }), /CONFLICT|ALTERAD|changed/i);
    await assert.rejects(backend.invoke('not_a_command'), /Unknown backend command/);
    await assert.rejects(backend.invoke('cleanup_orphaned_media'), /Unknown backend command/);
    await assert.rejects(backend.invoke('get_note', { vaultId }), /Invalid argument noteId/);
    await assert.rejects(backend.invoke('music_stream_url', { url: 'https://127.0.0.1/live.mp3' }), /MUSIC_URL_INVALID/);
    const musicUrl = await backend.invoke('music_stream_url', { url: 'https://radio.example/live.mp3' });
    assert.match(musicUrl, /^http:\/\/127\.0\.0\.1:\d+\/music\//);
    const results = await Promise.all(Array.from({ length: 12 }, () => backend.invoke('get_note', { vaultId, noteId: original.id })));
    assert.ok(results.every(value => value.document.elements[0].text === 'Saved through Electron IPC'));
    assert.deepEqual(await backend.invoke('list_deleted_note_ids', { vaultId, operationId: randomUUID() }), []);
    const otherVault = await backend.invoke('create_vault', { name: 'Other vault' });
    await backend.invoke('switch_vault', { vaultId: otherVault.vaults.at(-1).id });
    await assert.rejects(backend.invoke('list_deleted_note_ids', { vaultId, operationId: randomUUID() }), /NOTE_LOAD_VAULT_CHANGED/);
    const dataDir = existsSync(join(temp, 'Ômega Notes Dev', 'vaults.json')) ? 'Ômega Notes Dev' : 'Ômega Notes';
    const files = await readFile(join(temp, dataDir, 'vaults.json'), 'utf8');
    assert.ok(files.includes('Electron test'));
    assert.equal(await backend.invoke('updater_ready'), false);
    assert.deepEqual(failures, []);
});

test('a crashing backend rejects requests instead of leaving pending promises', { timeout: 30_000 }, async t => {
    const backend = new Backend(process.execPath, ['-e', `process.stdout.write('{"ready":true}\\n');process.stdin.once('data',()=>process.exit(7))`], () => {}, () => {});
    t.after(() => backend.stop());
    await assert.rejects(backend.invoke('example'), /Backend exited/);
});

test('a backend startup failure includes stderr details', { timeout: 30_000 }, async t => {
    const script = `process.stderr.write('Ômega Notes backend: failed .key permissions\\n', () => process.exit(1))`;
    const backend = new Backend(process.execPath, ['-e', script], () => {}, () => {});
    t.after(() => backend.stop());
    await assert.rejects(backend.ready(), error => {
        assert.match(error.message, /Backend exited \(1\):/);
        assert.match(error.message, /failed \.key permissions/);
        return true;
    });
});

test('note summaries remain available after repeated vault round trips', { timeout: 30_000 }, async t => {
    const temp = await mkdtemp(join(tmpdir(), 'omega-vault-roundtrip-'));
    const events = [];
    const backend = new Backend(executable, ['--documents-dir', temp, '--cache-dir', join(temp, 'cache')], event => events.push(event), () => {});
    t.after(async () => { await backend.stop(); await rm(temp, { recursive: true, force: true }); });
    await backend.ready();
    const first = await backend.invoke('create_vault', { name: 'First' });
    const firstId = first.vaults.at(-1).id;
    const second = await backend.invoke('create_vault', { name: 'Second' });
    const secondId = second.vaults.at(-1).id;
    await backend.invoke('switch_vault', { vaultId: firstId });
    const firstNote = await backend.invoke('create_note', { noteTitle: 'First note' });
    await backend.invoke('switch_vault', { vaultId: secondId });
    const secondNote = await backend.invoke('create_note', { noteTitle: 'Second note' });
    const observerId = randomUUID();

    for (const [vaultId, expectedNoteId] of [
        [firstId, firstNote.id], [secondId, secondNote.id], [firstId, firstNote.id],
        [secondId, secondNote.id], [firstId, firstNote.id],
    ]) {
        await backend.invoke('switch_vault', { vaultId });
        const channel = randomUUID();
        await backend.invoke('stream_note_summaries', {
            vaultId, observerId, resetObserverSnapshot: true, external: false,
            operationId: randomUUID(), onItem: { __omegaChannel: channel },
        });
        const stream = events.filter(event => event.channel === channel).map(event => event.payload);
        assert.equal(stream.at(-1).event, 'complete');
        assert.ok(stream.some(event => event.event === 'item' && event.data.id === expectedNoteId));
    }
});

test('saved notes and vault registry survive a backend process restart', { timeout: 30_000 }, async t => {
    const temp = await mkdtemp(join(tmpdir(), 'omega-backend-restart-'));
    const cache = join(temp, 'cache');
    const startBackend = () => new Backend(executable, ['--documents-dir', temp, '--cache-dir', cache], () => {}, () => {});
    let backend = startBackend();
    t.after(async () => { await backend.stop(); await rm(temp, { recursive: true, force: true }); });
    await backend.ready();

    const created = await backend.invoke('create_vault', { name: 'Restart persistence' });
    const vaultId = created.vaults.at(-1).id;
    await backend.invoke('switch_vault', { vaultId });
    const note = await backend.invoke('create_note', { noteTitle: 'Persisted note' });
    const document = structuredClone(note.document);
    document.elements[0].text = 'Persists across backend restart';
    await backend.invoke('save_note', {
        vaultId,
        noteId: note.id,
        noteTitle: note.title,
        document,
        expectedNote: { title: note.title, document: note.document },
    });

    await backend.stop();
    backend = startBackend();
    await backend.ready();
    await backend.invoke('switch_vault', { vaultId });

    const library = await backend.invoke('list_notes', { vaultId, external: false });
    assert.ok(library.notes.some(saved =>
        saved.id === note.id && saved.document.elements[0].text === 'Persists across backend restart'));
});

test('note summary loading survives entries the external observer cannot index', { timeout: 30_000 }, async t => {
    if (process.platform === 'win32') return t.skip('non-UTF-8 filenames are not supported on Windows');
    const temp = await mkdtemp(join(tmpdir(), 'omega-invalid-note-entry-'));
    const events = [];
    const backend = new Backend(executable, ['--documents-dir', temp, '--cache-dir', join(temp, 'cache')], event => events.push(event), () => {});
    t.after(async () => { await backend.stop(); await rm(temp, { recursive: true, force: true }); });
    await backend.ready();
    const library = await backend.invoke('create_vault', { name: 'Invalid entry test' });
    const vaultId = library.vaults.at(-1).id;
    await backend.invoke('switch_vault', { vaultId });
    const note = await backend.invoke('create_note', { noteTitle: 'Still readable' });
    const invalidDataDir = existsSync(join(temp, 'Ômega Notes Dev')) ? 'Ômega Notes Dev' : 'Ômega Notes';
    const notesPath = Buffer.from(join(temp, invalidDataDir, 'vaults', vaultId, 'notes'));
    await writeFile(Buffer.concat([notesPath, Buffer.from('/'), Buffer.from([0xff]), Buffer.from('.omega')]), 'invalid');

    for (const external of [false, true]) {
        const channel = randomUUID();
        await backend.invoke('stream_note_summaries', {
            vaultId, observerId: randomUUID(), resetObserverSnapshot: true, external,
            operationId: randomUUID(), onItem: { __omegaChannel: channel },
        });
        const stream = events.filter(event => event.channel === channel).map(event => event.payload);
        assert.equal(stream.at(-1).event, 'complete');
        assert.ok(stream.some(event => event.event === 'item' && event.data.id === note.id));
        assert.ok(stream.at(-1).data.issues.length > 0);
    }
});
