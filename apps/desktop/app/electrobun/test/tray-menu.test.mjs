import { test } from '../../../frontend/test/bun-test.mjs';
import assert from 'node:assert/strict';
import { TrayController, dynamicTrayLabels, trayIconVariant, validateTrayConfiguration } from '../src/bun/tray.ts';

const labels = {
	show: 'Show', hide: 'Hide', start: 'Start', pause: 'Pause', reset: 'Reset',
	musicPlay: 'Play music', musicPause: 'Pause music', musicNext: 'Next', update: 'Update', exit: 'Exit',
};

test('tray labels track visibility and playback state', () => {
	assert.deepEqual(dynamicTrayLabels(labels, { visible: false, pomodoroRunning: false, musicPlaying: false }), {
		visibility: 'Show', pomodoro: 'Start', music: 'Play music',
	});
	assert.deepEqual(dynamicTrayLabels(labels, { visible: true, pomodoroRunning: true, musicPlaying: true }), {
		visibility: 'Hide', pomodoro: 'Pause', music: 'Pause music',
	});
});

test('tray icon variant tracks music and Pomodoro independently', () => {
	assert.equal(trayIconVariant({ pomodoroRunning: false, musicPlaying: false }), 'idle');
	assert.equal(trayIconVariant({ pomodoroRunning: false, musicPlaying: true }), 'music');
	assert.equal(trayIconVariant({ pomodoroRunning: true, musicPlaying: false }), 'pomodoro');
	assert.equal(trayIconVariant({ pomodoroRunning: true, musicPlaying: true }), 'both');
});

test('tray controller swaps icons, emits actions and honors disabled pomodoro', () => {
	const images = [], menus = [], actions = [];
	let clickHandler;
	let toggles = 0;
	const tray = {
		setImage: path => images.push(path),
		setMenu: menu => menus.push(menu),
		on: (_name, handler) => { clickHandler = handler; },
	};
	const icons = { idle: 'idle.png', music: 'music.png', pomodoro: 'pomodoro.png', both: 'both.png' };
	const controller = new TrayController({ tray, icons, labels, emitAction: action => actions.push(action), toggleVisibility: () => { toggles++; } });
	controller.configure({ labels, pomodoroRunning: true, musicPlaying: true, pomodoroEnabled: false });
	assert.deepEqual(images, ['both.png']);
	assert.equal(menus.at(-1).find(item => item.action === 'pomodoro-toggle').enabled, false);
	clickHandler({ data: { action: 'pomodoro-toggle' } });
	clickHandler({ data: { action: 'music-play-pause' } });
	clickHandler({ data: { action: 'visibility' } });
	clickHandler({ data: { action: '' } });
	assert.equal(toggles, 2);
	assert.deepEqual(actions, ['music-play-pause']);
	controller.setVisible(true);
	assert.equal(menus.at(-1).find(item => item.action === 'visibility').label, 'Hide');
	controller.configure({ labels, pomodoroRunning: false, musicPlaying: false, pomodoroEnabled: true });
	assert.equal(images.at(-1), 'idle.png');
	assert.throws(() => validateTrayConfiguration({ labels: {}, pomodoroRunning: false, musicPlaying: false, pomodoroEnabled: true }), /Invalid tray/);
});
