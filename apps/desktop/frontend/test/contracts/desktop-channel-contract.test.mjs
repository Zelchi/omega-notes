import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { Channel, invoke } from '../../src/shared/lib/desktop.ts';

test('desktop channels preserve late stream events and close on exit, ordinary completion, or failure', async () => {
	const oldWindow = globalThis.window;
	let deliver;
	let rejectCommand = false;
	const calls = [];
	globalThis.window = { omegaDesktop: {
		onChannel(callback) { deliver = callback; },
		async invoke(command, args) {
			calls.push({ command, args });
			if (rejectCommand) throw Error('RPC failed');
			return 'ok';
		},
	} };
	try {
		const stream = new Channel();
		const received = [];
		stream.onmessage = message => received.push(message);
		assert.equal(await invoke('stream_note_summaries', { nested: [stream] }), 'ok');
		assert.deepEqual(calls[0].args, { nested: [{ __omegaChannel: stream.id }] });
		deliver(stream.id, { kind: 'batch' });
		deliver(stream.id, { kind: 'exit' });
		deliver(stream.id, { kind: 'batch' });
		assert.deepEqual(received.map(message => message.kind), ['batch', 'exit']);

		for (const command of ['stream_note_summaries', 'read_studies']) {
			const persistent = new Channel();
			const events = [];
			persistent.onmessage = message => events.push(message);
			await invoke(command, { output: persistent });
			deliver(persistent.id, { kind: 'batch' });
			deliver(persistent.id, { kind: 'exit' });
			assert.deepEqual(events.map(message => message.kind), ['batch', 'exit'], `${command} must survive its RPC response`);
		}

		const ordinary = new Channel();
		ordinary.onmessage = () => assert.fail('ordinary channel should be closed');
		await invoke('ordinary_command', { channel: ordinary });
		deliver(ordinary.id, {});

		const failed = new Channel();
		failed.onmessage = () => assert.fail('failed channel should be closed');
		rejectCommand = true;
		await assert.rejects(invoke('stream_note_summaries', { channel: failed }), /RPC failed/);
		deliver(failed.id, {});
	} finally {
		globalThis.window = oldWindow;
	}
});

test('persistent stream commands are wired through consumers, Blood backend and the Electron bridge', async () => {
	const [desktop, notes, studies, mainBlood, electronPreload, electronMain] = await Promise.all([
		source('../../src/shared/lib/desktop.ts'),
		source('../../src/entities/note/api/desktop-notes.repository.ts'),
		source('../../src/entities/study/api/studies.repository.ts'),
		source('../../../backend/src/protocol/long_commands.blood'),
		source('../../../app/electron/src/preload.ts'),
		source('../../../app/electron/src/main.ts'),
	]);
	const contracts = [
		{ command: 'stream_note_summaries', field: 'onItem', consumer: notes, handler: 'long_stream_handle' },
		{ command: 'read_studies', field: 'onItem', consumer: studies, handler: 'long_handle_read_studies' },
	];
	const functions = new Map(
		[...mainBlood.matchAll(/^(?:pub |priv )?fn ([a-zA-Z0-9_]+)\([\s\S]*?^\}[ \t]*$/gm)].map(match => [match[1], match[0]]),
	);
	const reachable = (name, seen = new Set()) => {
		if (seen.has(name)) return '';
		seen.add(name);
		const body = functions.get(name) ?? '';
		let combined = body;
		for (const match of body.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g)) {
			combined += `\n${reachable(match[1], seen)}`;
		}
		return combined;
	};
	for (const { command, field, consumer, handler } of contracts) {
		assert.ok(consumer.includes(`"${command}"`), `${command} consumer`);
		assert.ok(consumer.includes(field), `${command} channel argument`);
		assert.match(mainBlood, new RegExp(`if request\\.command == "${command}" \\{[\\s\\S]{0,200}${handler}\\(`));
		assert.ok(functions.has(handler), `${handler} handler function`);
		assert.match(reachable(handler), new RegExp(`channel_id\\(\\s*args,\\s*"${field}"\\)`));
		assert.ok(desktop.includes(`command !== '${command}'`), `${command} remains open after the RPC response`);
	}
	assert.match(electronPreload, /ipcRenderer\.invoke\('omega:invoke', command, args\)/);
	assert.match(electronPreload, /ipcRenderer\.on\('omega:channel', listener\)/);
	assert.match(electronMain, /ipcMain\.handle\('omega:invoke'/);
	assert.match(electronMain, /send\('omega:channel', message\['channel'\], message\['payload'\]\)/);
});

async function source(path) {
	const { readFile } = await import('node:fs/promises');
	return (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
}
