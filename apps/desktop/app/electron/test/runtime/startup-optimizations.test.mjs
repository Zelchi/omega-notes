import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const main = await readFile(new URL('../../src/main.ts', import.meta.url), 'utf8');

test('Electron creates the BrowserWindow before waiting for backend readiness', () => {
	const browserWindowIndex = main.indexOf('window = new BrowserWindow({');
	const backendReadyIndex = main.indexOf('void backend.ready()');
	const loadIndex = main.indexOf('if (devUrl) await window.loadURL(devUrl); else await window.loadFile(');
	assert.ok(browserWindowIndex > 0, 'BrowserWindow creation found');
	assert.ok(backendReadyIndex > browserWindowIndex, 'backend startup begins after early window creation');
	assert.ok(loadIndex > backendReadyIndex, 'renderer loads without awaiting backend readiness');
	assert.doesNotMatch(main, /backend\.ready\(\),\s*\]\);/);
});

test('Electron applies background throttling, production DevTools policy and V8 cache options', () => {
	assert.match(main, /backgroundThrottling: true,/);
	assert.match(main, /devTools: development,/);
	assert.match(main, /v8CacheOptions: 'bypassHeatCheck',/);
	assert.match(main, /Menu\.setApplicationMenu\(null\);/);
});

test('Electron reports backend startup failures without a second renderer load error', () => {
	assert.match(main, /startupFailed = true;[\s\S]*?dialog\.showErrorBox\('Ômega Notes', String\(error\)\);/);
	assert.equal((main.match(/if \(!quitting && !startupFailed\) dialog\.showErrorBox\('Ômega Notes', String\(error\)\);/g) || []).length, 2);
});

test('Electron defers tray creation and icon decoding until after the main window appears', () => {
	assert.match(main, /window\.once\('ready-to-show', \(\) => \{[\s\S]*?windowReadyToShow = true;[\s\S]*?show\(\);[\s\S]*?trayInitTimer = setTimeout\(initializeTray, 0\);/);
	const readyToShowIndex = main.indexOf("window.once('ready-to-show'");
	const initializeTrayIndex = main.indexOf('const initializeTray = (): void => {');
	const iconIndex = main.indexOf("nativeImage.createFromPath(join(appRoot, 'icons/128x128.png'))");
	const trayIndex = main.indexOf('new Tray(trayIcons.idle)');
	assert.ok(readyToShowIndex > 0 && initializeTrayIndex > 0);
	assert.ok(iconIndex > initializeTrayIndex, 'icons are decoded inside the deferred initializer');
	assert.ok(trayIndex > initializeTrayIndex, 'tray is created inside the deferred initializer');
	assert.doesNotMatch(main, /icon: windowIcon/);
});
