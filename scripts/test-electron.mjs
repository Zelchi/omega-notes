import { spawnSync } from 'node:child_process';
import { buildBlood, desktop } from './blood.mjs';

buildBlood();
const result = spawnSync(process.execPath, [
    '--test',
    'apps/desktop/bridge/electron/test/backend.test.mjs',
    'apps/desktop/bridge/electron/test/bridge.test.mjs',
    'apps/desktop/bridge/electron/test/image-protocol.test.mjs',
    'apps/desktop/bridge/electron/test/storage.test.mjs',
    'apps/desktop/bridge/electron/test/tray-menu.test.mjs',
    'apps/desktop/bridge/electron/test/updater-install.test.mjs',
], { cwd: process.cwd(), stdio: 'inherit' });
process.exit(result.status ?? 1);
