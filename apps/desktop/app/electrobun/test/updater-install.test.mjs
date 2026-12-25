import { test } from '../../../frontend/test/bun-test.mjs';
import assert from 'node:assert/strict';
import { installAndRelaunch, shouldRelaunchAfterInstall } from '../src/bun/updater-install.ts';

test('relaunches and quits after a successful update installation', async () => {
    const calls = [];
    await installAndRelaunch(
        async () => calls.push('install'),
        () => calls.push('relaunch'),
        async () => calls.push('quit'),
    );
    assert.deepEqual(calls, ['install', 'relaunch', 'quit']);
});

test('Windows installer /P /R relaunches itself while Linux relaunches from the bridge', () => {
    assert.equal(shouldRelaunchAfterInstall('linux'), true);
    assert.equal(shouldRelaunchAfterInstall('win32'), false);
});

test('does not relaunch or quit when update installation fails', async () => {
    const calls = [];
    await assert.rejects(installAndRelaunch(
        async () => { calls.push('install'); throw new Error('install failed'); },
        () => calls.push('relaunch'),
        async () => calls.push('quit'),
    ), /install failed/);
    assert.deepEqual(calls, ['install']);
});
