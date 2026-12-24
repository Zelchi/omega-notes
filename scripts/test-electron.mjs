import { spawnSync } from 'node:child_process';
import { buildBlood, desktop, root } from './blood.mjs';

let env = { ...process.env };
if (process.platform === 'win32') {
    const build = spawnSync('cargo', ['build', '--locked', '--manifest-path', 'apps/desktop/backend/Cargo.toml'], { cwd: root, stdio: 'inherit' });
    if (build.status !== 0) process.exit(build.status ?? 1);
    env.OMEGA_BACKEND = `${root}/apps/desktop/backend/target/debug/omega-notes-backend.exe`;
} else {
    buildBlood();
    env.OMEGA_BACKEND = `${root}/apps/desktop/backend-blood/omega-notes-backend`;
}
const result = spawnSync(process.execPath, [
    '--test',
    'apps/desktop/bridge/electron/test/backend.test.mjs',
    'apps/desktop/bridge/electron/test/bridge.test.mjs',
    'apps/desktop/bridge/electron/test/image-protocol.test.mjs',
    'apps/desktop/bridge/electron/test/storage.test.mjs',
    'apps/desktop/bridge/electron/test/tray-menu.test.mjs',
    'apps/desktop/bridge/electron/test/updater-install.test.mjs',
], { cwd: root, stdio: 'inherit', env });
process.exit(result.status ?? 1);
