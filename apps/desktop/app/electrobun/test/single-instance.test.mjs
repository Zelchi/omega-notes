import { test } from '../../../frontend/test/bun-test.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { acquireSingleInstance } from '../src/bun/single-instance.ts';

const waitFor = async (condition, timeout = 1500) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (condition()) return true;
        await new Promise(resolve => setTimeout(resolve, 20));
    }
    return condition();
};

// Unix domain sockets are only used on non-Windows platforms.
test.skipIf(process.platform === 'win32')('unix single instance notifies the first instance and releases its socket', async () => {
    const socketPath = `/tmp/omega-si-${process.pid}-${randomUUID().slice(0, 8)}.sock`;
    let focused = 0;
    const first = await acquireSingleInstance({ socketPath, onFocus: () => { focused++; } });
    assert.equal(first.acquired, true);
    assert.ok(existsSync(socketPath));
    const second = await acquireSingleInstance({ socketPath, onFocus: () => { focused++; } });
    assert.equal(second.acquired, false);
    assert.ok(await waitFor(() => focused === 1), `focus not delivered (${focused})`);
    await first.close();
    assert.equal(existsSync(socketPath), false);
    const third = await acquireSingleInstance({ socketPath });
    assert.equal(third.acquired, true);
    await third.close();
});

test('windows lock file uses an authenticated loopback socket', async t => {
    const directory = await mkdtemp(join(tmpdir(), 'omega-si-win-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const lockPath = join(directory, 'instance.lock');
    let focused = 0;
    const first = await acquireSingleInstance({ platform: 'win32', lockPath, onFocus: () => { focused++; } });
    assert.equal(first.acquired, true);
    assert.ok(existsSync(lockPath));
    const second = await acquireSingleInstance({ platform: 'win32', lockPath });
    assert.equal(second.acquired, false);
    assert.ok(await waitFor(() => focused === 1), `focus not delivered (${focused})`);
    await first.close();
    assert.equal(existsSync(lockPath), false);
});
