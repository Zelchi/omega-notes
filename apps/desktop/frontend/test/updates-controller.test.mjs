import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createRoot } from 'solid-js';

const state = globalThis.__updatesControllerTest = {
	configured: true,
	candidates: [],
	downloads: [],
	installs: [],
};

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier === '../api/updates.repository' && context.parentURL?.endsWith('/features/check-for-updates/model/updates.controller.ts')) {
			return {
				url: `data:text/javascript,${encodeURIComponent(`
					const state = globalThis.__updatesControllerTest;
					export const updatesConfigured = async () => state.configured;
					export const checkForUpdates = async () => state.candidates.shift() ?? null;
					export const downloadUpdate = async (update, onEvent) => {
						state.downloads.push(update.version);
						onEvent({ event: 'Started', data: { contentLength: 10 } });
						onEvent({ event: 'Progress', data: { chunkLength: 10 } });
						onEvent({ event: 'Finished' });
					};
					export const installUpdate = async (update) => { state.installs.push(update.version); };
				`)}`,
				shortCircuit: true,
			};
		}
		return nextResolve(specifier, context);
	},
});

const reset = () => {
	state.configured = true;
	state.candidates = [];
	state.downloads = [];
	state.installs = [];
};

test('requestUpdate checks a current app and installs a release in the same action', async () => {
	reset();
	const { useUpdatesController } = await import('../src/features/check-for-updates/model/updates.controller.ts');
	let dispose;
	let updates;
	createRoot(end => {
		dispose = end;
		updates = useUpdatesController(async () => true, () => true);
	});
	state.candidates = [null, { version: '0.9.0' }];
	await updates.requestUpdate();
	assert.equal(updates.status(), 'current');
	assert.deepEqual(state.downloads, []);
	assert.deepEqual(state.installs, []);

	await updates.requestUpdate();
	assert.equal(updates.version(), '0.9.0');
	assert.deepEqual(state.downloads, ['0.9.0']);
	assert.deepEqual(state.installs, ['0.9.0']);
	dispose();
});

test('requestUpdate defers installation when the app cannot install yet', async () => {
	reset();
	const { useUpdatesController } = await import('../src/features/check-for-updates/model/updates.controller.ts');
	let dispose;
	let canInstall = false;
	let updates;
	createRoot(end => {
		dispose = end;
		updates = useUpdatesController(async () => true, () => canInstall);
	});
	state.candidates = [{ version: '1.0.0' }];
	await updates.requestUpdate();
	assert.equal(updates.status(), 'available');
	assert.deepEqual(state.downloads, []);
	assert.deepEqual(state.installs, []);

	canInstall = true;
	await updates.requestUpdate();
	assert.deepEqual(state.downloads, ['1.0.0']);
	assert.deepEqual(state.installs, ['1.0.0']);
	dispose();
});

test('activate checks without installing until the user confirms install', async () => {
	reset();
	const { useUpdatesController } = await import('../src/features/check-for-updates/model/updates.controller.ts');
	let dispose;
	let updates;
	createRoot(end => {
		dispose = end;
		updates = useUpdatesController(async () => true, () => true);
	});
	state.candidates = [{ version: '2.0.0' }];
	await updates.activate();
	assert.equal(updates.status(), 'available');
	assert.deepEqual(state.downloads, []);
	assert.deepEqual(state.installs, []);

	await updates.activate();
	assert.deepEqual(state.downloads, ['2.0.0']);
	assert.deepEqual(state.installs, ['2.0.0']);
	dispose();
});

test('update checks refresh on focus, visibility and a periodic interval, and tray update uses requestUpdate', async () => {
	const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
	const [controller, app] = await Promise.all([
		source('../src/features/check-for-updates/model/updates.controller.ts'),
		source('../src/app/controller.ts'),
	]);
	assert.match(controller, /UPDATE_RECHECK_INTERVAL_MS = 30 \* 60 \* 1000/);
	assert.match(controller, /setInterval\(refresh, UPDATE_RECHECK_INTERVAL_MS\)/);
	assert.match(controller, /window\.addEventListener\("focus", onFocus\)/);
	assert.match(controller, /document\.addEventListener\("visibilitychange", onVisibilityChange\)/);
	assert.match(controller, /void check\(\{ silent: true \}\)/);
	assert.match(controller, /current === "available" \|\| current === "downloading" \|\| current === "installing"/);
	assert.match(app, /case "update": void updates\.requestUpdate\(\); break;/);
});
