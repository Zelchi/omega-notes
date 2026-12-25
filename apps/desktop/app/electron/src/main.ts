import {
	app,
	BrowserWindow,
	dialog,
	ipcMain,
	Menu,
	nativeImage,
	protocol,
	screen,
	shell,
	Tray,
	type FileFilter,
	type IpcMainInvokeEvent,
	type NativeImage,
	type WebContents,
} from 'electron';
import { readFile, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { Backend } from './backend';
import { StorageMigration } from './storage';
import { dynamicTrayLabels, trayIconVariant, type TrayIconVariant, type TrayLabels } from './tray-menu';
import { installAndRelaunch, shouldRelaunchAfterInstall } from './updater-install';
import { serveNoteImage } from './image-protocol';

if (process.platform === 'linux') app.commandLine.appendSwitch('disable-features', 'WaylandWpColorManagerV1');
protocol.registerSchemesAsPrivileged([{
	scheme: 'omega-image',
	privileges: { standard: true, secure: true, stream: true },
}]);

const directory = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(directory, '../..');
const desktop = resolve(directory, '../../..');
const pdfjsPackageRoot = process.env['OMEGA_DEV_URL']
	? dirname(createRequire(join(desktop, 'package.json')).resolve('pdfjs-dist/package.json'))
	: undefined;
const commands = new Set<string>(JSON.parse(await readFile(join(appRoot, 'commands.json'), 'utf8')) as string[]);
const development = !app.isPackaged;
const devUrl = development ? process.env['OMEGA_DEV_URL'] : undefined;
if (development) app.setPath('userData', process.env['OMEGA_DEV_PROFILE'] || join(app.getPath('appData'), 'omega-notes-dev'));
app.setName('Ômega Notes');
app.setAppUserModelId('com.omegastudy.app');
if (process.platform === 'linux') app.setDesktopName('com.omegastudy.app.desktop');

export let desktopReady: Promise<BrowserWindow | undefined> | undefined;

let window: BrowserWindow | undefined;
let tray: Tray | undefined;
let trayIcons: Record<TrayIconVariant, NativeImage> | undefined;
let backend: Backend | undefined;
let storageMigration: StorageMigration | undefined;
let quitting = false;
let shutdown: Promise<void> | undefined;
let trayRunning = false;
let trayMusicPlaying = false;
let trayPomodoroEnabled = true;
let trayIconState: TrayIconVariant = 'idle';
let trayLabels: TrayLabels = {
	show: 'Show',
	hide: 'Hide',
	start: 'Start timer',
	pause: 'Pause timer',
	reset: 'Reset timer',
	musicPlay: 'Play music',
	musicPause: 'Pause music',
	musicNext: 'Next station',
	update: 'Update',
	exit: 'Exit',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const emit = (event: string, payload: unknown): void => {
	if (window && !window.isDestroyed()) window.webContents.send('omega:event', event, payload);
};

const show = (): void => {
	if (!window) return;
	if (window.isMinimized()) window.restore();
	window.show();
	window.focus();
	refreshTray();
};

const hide = (): void => {
	if (!window) return;
	if (tray) window.hide(); else window.minimize();
	refreshTray();
};

function refreshTray(): void {
	if (!tray || !trayIcons || !window || window.isDestroyed()) return;
	const nextTrayIconState = trayIconVariant({ pomodoroRunning: trayRunning, musicPlaying: trayMusicPlaying });
	if (nextTrayIconState !== trayIconState) {
		tray.setImage(trayIcons[nextTrayIconState]);
		trayIconState = nextTrayIconState;
	}
	const labels = dynamicTrayLabels(trayLabels, {
		visible: window.isVisible(),
		pomodoroRunning: trayRunning,
		musicPlaying: trayMusicPlaying,
	});
	tray.setContextMenu(Menu.buildFromTemplate([
		{ label: labels.visibility, click: () => { if (window?.isVisible()) hide(); else show(); } },
		{ type: 'separator' },
		{ label: labels.pomodoro, enabled: trayPomodoroEnabled, click: () => emit('omega-tray-action', 'pomodoro-toggle') },
		{ label: trayLabels.reset, enabled: trayPomodoroEnabled, click: () => emit('omega-tray-action', 'pomodoro-reset') },
		{ type: 'separator' },
		{ label: labels.music, click: () => emit('omega-tray-action', 'music-play-pause') },
		{ label: trayLabels.musicNext, click: () => emit('omega-tray-action', 'music-next') },
		{ type: 'separator' },
		{ label: trayLabels.update, click: () => { show(); emit('omega-tray-action', 'update'); } },
		{ type: 'separator' },
		{
			label: trayLabels.exit,
			click: () => {
				if (process.platform === 'darwin') { show(); emit('omega-tray-action', 'exit'); }
				else setTimeout(() => emit('omega-tray-action', 'exit'), 150);
			},
		},
	]));
}

export function quit(): Promise<void> {
	if (shutdown) return shutdown;
	quitting = true;
	shutdown = (async () => {
		if (backend) {
			await Promise.race([
				backend.stop().catch(console.error),
				new Promise<void>(resolve => setTimeout(resolve, 5000)),
			]);
		}
		if (process.platform !== 'linux') {
			try { tray?.destroy(); } catch (error) { console.error(error); }
		}
		app.exit(0);
	})();
	return shutdown;
}

function validateSender(event: IpcMainInvokeEvent): void {
	if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
		throw new Error('Untrusted IPC sender');
	}
	const current = new URL(event.senderFrame.url);
	const expected = new URL(devUrl || pathToFileURL(join(desktop, 'frontend/dist/index.html')).href);
	if (current.origin !== expected.origin || current.pathname !== expected.pathname) {
		throw new Error('Untrusted IPC origin');
	}
}

function isTrustedMainFrame(contents: WebContents, requestingUrl: string | undefined, isMainFrame: boolean): boolean {
	if (!window || contents !== window.webContents || !isMainFrame || typeof requestingUrl !== 'string') return false;
	try {
		const current = new URL(requestingUrl);
		const expected = new URL(devUrl || pathToFileURL(join(desktop, 'frontend/dist/index.html')).href);
		return current.origin === expected.origin && current.pathname === expected.pathname;
	} catch {
		return false;
	}
}

function isTrustedMainAppFrame(contents: WebContents, requestingUrl: string | undefined, isMainFrame: boolean): boolean {
	if (!window || contents !== window.webContents || !isMainFrame) return false;
	return isTrustedMainFrame(contents, requestingUrl || contents.getURL(), isMainFrame);
}

async function invoke(command: string, args: Record<string, unknown>): Promise<unknown> {
	switch (command) {
		case 'storage_import_snapshot': return storageMigration?.snapshot() ?? null;
		case 'storage_import_complete': await storageMigration?.complete(); return;
		case 'storage_import_backup': {
			if (!storageMigration) throw new Error('No settings import requested');
			await storageMigration.backup(args['snapshot']);
			return;
		}
		case 'window_is_maximized': return window?.isMaximized() ?? false;
		case 'window_axis_sizes': {
			if (!window) return null;
			const bounds = window.getBounds();
			const { workArea } = screen.getDisplayMatching(bounds);
			return { width: bounds.width, height: bounds.height, workWidth: workArea.width, workHeight: workArea.height };
		}
		case 'window_is_visible': return window?.isVisible() ?? false;
		case 'window_toggle_maximize': if (window?.isMaximized()) window.unmaximize(); else window?.maximize(); return;
		case 'window_minimize': window?.minimize(); return;
		case 'window_close': window?.close(); return;
		case 'window_destroy': return quit();
		case 'hide_main_window': hide(); return;
		case 'show_main_window': show(); return;
		case 'exit_main_app': return quit();
		case 'is_gnome_desktop': return process.platform === 'linux' && /(^|:)gnome(?:-|:|$)/i.test(process.env['XDG_CURRENT_DESKTOP'] || '');
		case 'set_window_background_color':
			if (typeof args['color'] !== 'string' || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(args['color'])) throw new Error('Invalid window color');
			window?.setBackgroundColor(args['color']);
			return;
		case 'configure_tray_menu': {
			const rawLabels = args['labels'];
			const keys: (keyof TrayLabels)[] = ['show', 'hide', 'start', 'pause', 'reset', 'musicPlay', 'musicPause', 'musicNext', 'update', 'exit'];
			if (
				!isRecord(rawLabels)
				|| keys.some(key => {
					const value = rawLabels[key];
					return typeof value !== 'string' || !value.trim() || value.length > 160;
				})
				|| typeof args['pomodoroRunning'] !== 'boolean'
				|| typeof args['musicPlaying'] !== 'boolean'
				|| typeof args['pomodoroEnabled'] !== 'boolean'
			) {
				throw new Error('Invalid tray configuration');
			}
			trayLabels = rawLabels as unknown as TrayLabels;
			trayRunning = args['pomodoroRunning'];
			trayMusicPlaying = args['musicPlaying'];
			trayPomodoroEnabled = args['pomodoroEnabled'];
			refreshTray();
			return;
		}
		case 'dialog_confirm': {
			if (typeof args['message'] !== 'string' || args['message'].length > 32_000) throw new Error('Invalid dialog message');
			if (!window) return false;
			const options = isRecord(args['options']) ? args['options'] : {};
			const kind = options['kind'] === 'error' ? 'error' : options['kind'] === 'warning' ? 'warning' : 'question';
			const result = await dialog.showMessageBox(window, {
				type: kind,
				title: String(options['title'] || 'Ômega Notes'),
				message: args['message'],
				buttons: [String(options['okLabel'] || 'OK'), String(options['cancelLabel'] || 'Cancel')],
				defaultId: 0,
				cancelId: 1,
				noLink: true,
			});
			return result.response === 0;
		}
		case 'dialog_open': {
			if (!window) return null;
			const options = isRecord(args['options']) ? args['options'] : {};
			const rawFilters = options['filters'];
			const filters: FileFilter[] | undefined = Array.isArray(rawFilters)
				? rawFilters.filter((filter): filter is FileFilter =>
					isRecord(filter)
					&& typeof filter['name'] === 'string'
					&& Array.isArray(filter['extensions'])
					&& filter['extensions'].every((extension): extension is string => typeof extension === 'string' && /^\w+$/.test(extension)))
				: undefined;
			const result = await dialog.showOpenDialog(window, {
				title: typeof options['title'] === 'string' ? options['title'] : undefined,
				properties: [options['directory'] ? 'openDirectory' : 'openFile', ...(options['multiple'] ? ['multiSelections' as const] : [])],
				filters,
			});
			return result.canceled ? null : options['multiple'] ? result.filePaths : result.filePaths[0];
		}
		case 'open_url': {
			if (typeof args['url'] !== 'string' || args['url'].length > 16_384) throw new Error('Invalid external URL');
			const url = new URL(args['url']);
			if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) throw new Error('Unsupported external URL');
			await shell.openExternal(url.href);
			return;
		}
		case 'updater_ready': return app.isPackaged && await backend!.invoke<boolean>(command, args);
		case 'updater_install': {
			if (!app.isPackaged) throw new Error('Updates require a packaged app');
			if (!shouldRelaunchAfterInstall()) {
				await backend!.invoke(command, args);
				await quit();
				return;
			}
			await installAndRelaunch(
				() => backend!.invoke(command, args),
				() => app.relaunch(),
				quit,
			);
			return;
		}
		default:
			if (!commands.has(command)) throw new Error('Unknown desktop command');
			return backend!.invoke(command, args);
	}
}

if (!app.requestSingleInstanceLock()) {
	app.exit(0);
} else {
	app.on('second-instance', () => { if (window) show(); });
	app.on('before-quit', event => {
		if (quitting) return;
		event.preventDefault();
		if (window) { show(); emit('omega-tray-action', 'exit'); }
	});
	app.on('activate', () => { if (window) show(); });
	app.on('window-all-closed', () => { void quit(); });
	if (process.platform === 'linux') {
		process.once('SIGTERM', () => {
			if (window && !window.isDestroyed()) app.quit();
			else void quit();
		});
	}
	desktopReady = app.whenReady().then(async () => {
		storageMigration = new StorageMigration({
			argv: process.argv,
			platform: process.platform,
			dataDir: app.getPath('userData'),
			autoMigrate: process.platform === 'win32',
		});
		try {
			await storageMigration.initialize();
		} catch (error) {
			dialog.showErrorBox('Ômega Notes', String(error));
			await quit();
			return undefined;
		}
		if (process.platform === 'win32') process.env['OMEGA_WINDOWS_UPDATER'] = '1';
		const executable = development && process.env['OMEGA_BACKEND']
			? resolve(process.env['OMEGA_BACKEND'])
			: app.isPackaged
				? join(process.resourcesPath, 'bin', `omega-notes-backend${process.platform === 'win32' ? '.exe' : ''}`)
				: join(desktop, 'backend', `omega-notes-backend${process.platform === 'win32' ? '.exe' : ''}`);
		backend = new Backend(
			executable,
			[
				...(development ? ['--dev'] : []),
				'--documents-dir',
				(development && process.env['OMEGA_DEV_DOCUMENTS']) || app.getPath('documents'),
				'--cache-dir',
				join(app.getPath('userData'), 'cache'),
			],
			message => {
				if (typeof message['event'] === 'string') emit(message['event'], message['payload']);
				else if (typeof message['channel'] === 'string' && window && !window.isDestroyed()) {
					window.webContents.send('omega:channel', message['channel'], message['payload']);
				}
			},
			error => {
				if (!quitting && window) {
					dialog.showErrorBox('Ômega Notes', `O backend encerrou. Copie qualquer texto não salvo antes de reabrir o aplicativo.\n\n${error.message}`);
				}
			},
		);
		try {
			await backend.ready();
			protocol.handle('omega-image', request => serveNoteImage(
				request,
				(vaultId, imageId) => backend!.invoke<string>('resolve_note_image_path', { vaultId, imageId }),
				process.env['OMEGA_DEV_URL'] ? pdfjsPackageRoot : join(desktop, 'frontend/dist'),
			));
			const windowIcon = nativeImage.createFromPath(join(appRoot, 'icons/128x128.png'));
			trayIcons = {
				idle: windowIcon,
				music: nativeImage.createFromPath(join(appRoot, 'icons/tray-icon-music.png')),
				pomodoro: nativeImage.createFromPath(join(appRoot, 'icons/tray-icon-pomodoro.png')),
				both: nativeImage.createFromPath(join(appRoot, 'icons/tray-icon-both.png')),
			};
			window = new BrowserWindow({
				width: 1000,
				height: 700,
				minWidth: 858,
				minHeight: 700,
				title: 'Ômega',
				frame: false,
				transparent: true,
				show: false,
				backgroundColor: '#00000000',
				icon: windowIcon,
				webPreferences: {
					preload: join(directory, 'preload.cjs'),
					contextIsolation: true,
					nodeIntegration: false,
					sandbox: true,
					spellcheck: false,
				},
			});
			Menu.setApplicationMenu(null);
			ipcMain.handle('omega:invoke', (event, command: unknown, args: unknown = {}) => {
				validateSender(event);
				if (typeof command !== 'string' || !isRecord(args)) throw new Error('Invalid desktop request');
				return invoke(command, args);
			});
			window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
			window.webContents.on('will-navigate', event => event.preventDefault());
			window.webContents.on('will-attach-webview', event => event.preventDefault());
			window.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => callback(
				contents === window?.webContents && (
					permission === 'clipboard-sanitized-write'
					|| (permission === 'clipboard-read' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
					|| (permission === 'pointerLock' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
					|| (permission === 'fullscreen' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
				),
			));
			window.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) =>
				contents === window?.webContents && (
					permission === 'clipboard-sanitized-write'
					|| (permission === 'clipboard-read' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
					|| (permission === 'pointerLock' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
					|| (permission === 'fullscreen' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
				),
			);
			window.on('resize', () => emit('window-resized', null));
			window.on('move', () => emit('window-resized', null));
			screen.on('display-metrics-changed', () => emit('window-resized', null));
			screen.on('display-removed', () => emit('window-resized', null));
			window.on('maximize', () => emit('window-resized', null));
			window.on('unmaximize', () => emit('window-resized', null));
			window.on('close', event => { if (!quitting) { event.preventDefault(); emit('window-close-requested', null); } });
			try {
				tray = new Tray(trayIcons.idle);
				tray.setToolTip('Ômega Notes');
				tray.on('click', () => { if (window?.isVisible()) hide(); else show(); });
				refreshTray();
			} catch (error) {
				console.error('Tray unavailable:', error);
			}
			window.once('ready-to-show', () => show());
			if (devUrl) await window.loadURL(devUrl); else await window.loadFile(join(desktop, 'frontend/dist/index.html'));
			await unlink(join(app.getPath('userData'), 'updates/omega-notes-update.exe')).catch(() => {});
			return window;
		} catch (error) {
			dialog.showErrorBox('Ômega Notes', String(error));
			await quit();
			return undefined;
		}
	});
}
