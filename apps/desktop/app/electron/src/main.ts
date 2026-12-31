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
import { readFile } from 'node:fs/promises';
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
	privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true },
}]);

const directory = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(directory, '../..');
const desktop = resolve(directory, '../../..');
const development = process.env['OMEGA_DEV'] === '1' || !app.isPackaged;
const devUrl = development ? process.env['OMEGA_DEV_URL'] : undefined;
const pdfjsPackageRoot = devUrl
	? dirname(createRequire(join(desktop, 'package.json')).resolve('pdfjs-dist/package.json'))
	: undefined;
const expectedAppUrl = new URL(devUrl || pathToFileURL(join(desktop, 'frontend/dist/index.html')).href);
let commands = new Set<string>();
if (development) app.setPath('userData', process.env['OMEGA_DEV_PROFILE'] || join(app.getPath('appData'), 'omega-notes-dev'));
app.setName('Ômega Notes');
app.setAppUserModelId('com.omegastudy.app');
if (process.platform === 'linux') app.setDesktopName('com.omegastudy.app.desktop');

export let desktopReady: Promise<BrowserWindow | undefined> | undefined;

let window: BrowserWindow | undefined;
let windowReadyToShow = false;
let tray: Tray | undefined;
let trayIcons: Record<TrayIconVariant, NativeImage> | undefined;
let trayInitTimer: ReturnType<typeof setTimeout> | undefined;
let backend: Backend | undefined;
let storageMigration: StorageMigration | undefined;
let quitting = false;
let startupFailed = false;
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
	if (!window || !windowReadyToShow) return;
	if (window.isMinimized()) window.restore();
	window.show();
	window.focus();
	refreshTray();
};

const hide = (): void => {
	if (!window || !windowReadyToShow) return;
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

let resizeTimer: ReturnType<typeof setTimeout> | undefined;

const scheduleResizeEmit = (): void => {
	if (resizeTimer) return;
	resizeTimer = setTimeout(() => {
		resizeTimer = undefined;
		emit('window-resized', null);
	}, 20);
};

const stripImportSettingsArgs = (argv: string[]): string[] => {
	const cleaned: string[] = [];
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i]!;
		if (arg === '--import-settings') {
			i++;
			continue;
		}
		if (arg.startsWith('--import-settings=')) continue;
		cleaned.push(arg);
	}
	return cleaned;
};

export function quit(): Promise<void> {
	if (shutdown) return shutdown;
	quitting = true;
	if (resizeTimer) {
		clearTimeout(resizeTimer);
		resizeTimer = undefined;
	}
	if (trayInitTimer) {
		clearTimeout(trayInitTimer);
		trayInitTimer = undefined;
	}
	shutdown = (async () => {
		if (backend) {
			let stopped = false;
			await Promise.race([
				backend.stop().catch(console.error).then(() => { stopped = true; }),
				new Promise<void>(resolve => setTimeout(resolve, 5000)),
			]);
			if (!stopped) backend.forceKill();
		}
		if (process.platform !== 'linux') {
			try { tray?.destroy(); } catch (error) { console.error(error); }
		}
		app.exit(0);
	})();
	return shutdown;
}

const matchesExpectedAppUrl = (rawUrl: string): boolean => {
	try {
		const current = new URL(rawUrl);
		return current.protocol === expectedAppUrl.protocol
			&& current.origin === expectedAppUrl.origin
			&& current.host === expectedAppUrl.host
			&& current.pathname === expectedAppUrl.pathname;
	} catch {
		return false;
	}
};

function validateSender(event: IpcMainInvokeEvent): void {
	if (!window || !event.senderFrame || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
		throw new Error('Untrusted IPC sender');
	}
	if (!matchesExpectedAppUrl(event.senderFrame.url)) {
		throw new Error('Untrusted IPC origin');
	}
}

function isTrustedMainFrame(contents: WebContents, requestingUrl: string | undefined, isMainFrame: boolean): boolean {
	if (!window || contents !== window.webContents || !isMainFrame || typeof requestingUrl !== 'string') return false;
	return matchesExpectedAppUrl(requestingUrl);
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
			trayLabels = {
				show: rawLabels['show'] as string,
				hide: rawLabels['hide'] as string,
				start: rawLabels['start'] as string,
				pause: rawLabels['pause'] as string,
				reset: rawLabels['reset'] as string,
				musicPlay: rawLabels['musicPlay'] as string,
				musicPause: rawLabels['musicPause'] as string,
				musicNext: rawLabels['musicNext'] as string,
				update: rawLabels['update'] as string,
				exit: rawLabels['exit'] as string,
			};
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
			const title = typeof options['title'] === 'string' && options['title'].trim() && options['title'].length <= 256 ? options['title'] : 'Ômega Notes';
			const okLabel = typeof options['okLabel'] === 'string' && options['okLabel'].trim() && options['okLabel'].length <= 128 ? options['okLabel'] : 'OK';
			const cancelLabel = typeof options['cancelLabel'] === 'string' && options['cancelLabel'].trim() && options['cancelLabel'].length <= 128 ? options['cancelLabel'] : 'Cancel';
			const result = await dialog.showMessageBox(window, {
				type: kind,
				title,
				message: args['message'],
				buttons: [okLabel, cancelLabel],
				defaultId: 0,
				cancelId: 1,
				noLink: true,
			});
			return result.response === 0;
		}
		case 'dialog_open': {
			if (!window) return null;
			const options = isRecord(args['options']) ? args['options'] : {};
			const directoryOnly = options['directory'] === true;
			const multiple = options['multiple'] === true;
			const rawFilters = options['filters'];
			const filters: FileFilter[] | undefined = Array.isArray(rawFilters)
				? rawFilters.slice(0, 32).filter((filter): filter is FileFilter =>
					isRecord(filter)
					&& typeof filter['name'] === 'string'
					&& filter['name'].length > 0
					&& filter['name'].length <= 128
					&& Array.isArray(filter['extensions'])
					&& filter['extensions'].length > 0
					&& filter['extensions'].length <= 32
					&& filter['extensions'].every((extension): extension is string => typeof extension === 'string' && /^[A-Za-z0-9]{1,16}$/.test(extension)))
				: undefined;
			const title = typeof options['title'] === 'string' && options['title'].length <= 256 ? options['title'] : undefined;
			const result = await dialog.showOpenDialog(window, {
				title,
				properties: [directoryOnly ? 'openDirectory' : 'openFile', ...(multiple ? ['multiSelections' as const] : [])],
				filters,
			});
			return result.canceled ? null : multiple ? result.filePaths : result.filePaths[0];
		}
		case 'dialog_save': {
			if (!window) return null;
			const options = isRecord(args['options']) ? args['options'] : {};
			const rawFilters = options['filters'];
			const filters: FileFilter[] | undefined = Array.isArray(rawFilters)
				? rawFilters.slice(0, 32).filter((filter): filter is FileFilter =>
					isRecord(filter)
					&& typeof filter['name'] === 'string'
					&& filter['name'].length > 0
					&& filter['name'].length <= 128
					&& Array.isArray(filter['extensions'])
					&& filter['extensions'].length > 0
					&& filter['extensions'].length <= 32
					&& filter['extensions'].every((extension): extension is string => typeof extension === 'string' && /^[A-Za-z0-9]{1,16}$/.test(extension)))
				: undefined;
			const title = typeof options['title'] === 'string' && options['title'].length > 0 && options['title'].length <= 256
				? options['title'] : undefined;
			const rawDefaultPath = options['defaultPath'];
			const defaultPath = typeof rawDefaultPath === 'string' && rawDefaultPath.length > 0 && rawDefaultPath.length <= 4096
				&& !/[\x00-\x1f\x7f]/.test(rawDefaultPath)
				? resolve(app.getPath('documents'), rawDefaultPath) : undefined;
			const result = await dialog.showSaveDialog(window, { title, defaultPath, filters });
			return result.canceled ? null : result.filePath ?? null;
		}
		case 'open_url': {
			if (typeof args['url'] !== 'string' || args['url'].length > 16_384 || /[\x00-\x1f\x7f]/.test(args['url'])) throw new Error('Invalid external URL');
			const url = new URL(args['url']);
			if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) throw new Error('Unsupported external URL');
			await shell.openExternal(url.href);
			return;
		}
		case 'updater_ready': return !development && app.isPackaged && await backend!.invoke<boolean>(command, args);
		case 'updater_install': {
			if (development || !app.isPackaged) throw new Error('Updates require a packaged app');
			if (!shouldRelaunchAfterInstall()) {
				await backend!.invoke(command, args);
				await quit();
				return;
			}
			await installAndRelaunch(
				() => backend!.invoke(command, args),
				() => app.relaunch({ args: stripImportSettingsArgs(process.argv.slice(1)) }),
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
		if (!window || window.isDestroyed() || window.webContents.isCrashed()) {
			void quit();
			return;
		}
		show();
		emit('omega-tray-action', 'exit');
	});
	app.on('activate', () => { if (window) show(); });
	app.on('window-all-closed', () => { void quit(); });
	if (process.platform === 'linux') {
		const onSignal = (): void => {
			if (window && !window.isDestroyed() && !window.webContents.isCrashed()) app.quit();
			else void quit();
		};
		process.once('SIGTERM', onSignal);
		process.once('SIGINT', onSignal);
	}
	desktopReady = app.whenReady().then(async () => {
		storageMigration = new StorageMigration({
			argv: process.argv,
			platform: process.platform,
			dataDir: app.getPath('userData'),
			autoMigrate: process.platform === 'win32',
		});
		const migrationReady = storageMigration.initialize();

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
			webPreferences: {
				preload: join(directory, 'preload.cjs'),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				spellcheck: false,
				backgroundThrottling: true,
				devTools: development,
				v8CacheOptions: 'bypassHeatCheck',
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
		window.webContents.on('will-redirect', event => event.preventDefault());
		window.webContents.on('will-frame-navigate', event => event.preventDefault());
		window.webContents.on('will-attach-webview', event => event.preventDefault());
		window.webContents.on('render-process-gone', (_event, details) => {
			if (quitting) return;
			console.error('Renderer process exited unexpectedly:', details.reason);
			dialog.showErrorBox('Ômega Notes', 'A interface do aplicativo encerrou inesperadamente. Reabra o aplicativo para continuar.');
			void quit();
		});
		window.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => callback(
			contents === window?.webContents && (
				(permission === 'clipboard-sanitized-write' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
				|| (permission === 'clipboard-read' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
				|| (permission === 'pointerLock' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
				|| (permission === 'fullscreen' && isTrustedMainAppFrame(contents, details.requestingUrl, details.isMainFrame))
			),
		));
		window.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) =>
			contents === window?.webContents && (
				(permission === 'clipboard-sanitized-write' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
				|| (permission === 'clipboard-read' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
				|| (permission === 'pointerLock' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
				|| (permission === 'fullscreen' && isTrustedMainAppFrame(contents, details.requestingUrl, Boolean(details.isMainFrame)))
			),
		);
		window.on('resize', scheduleResizeEmit);
		window.on('move', scheduleResizeEmit);
		screen.on('display-metrics-changed', scheduleResizeEmit);
		screen.on('display-removed', scheduleResizeEmit);
		window.on('maximize', () => emit('window-resized', null));
		window.on('unmaximize', () => emit('window-resized', null));
		window.on('show', () => refreshTray());
		window.on('hide', () => refreshTray());
		window.on('minimize', () => refreshTray());
		window.on('restore', () => refreshTray());
		window.on('close', event => {
			if (quitting) return;
			if (!window || window.isDestroyed() || window.webContents.isCrashed()) {
				void quit();
				return;
			}
			event.preventDefault();
			emit('window-close-requested', null);
		});

		const initializeTray = (): void => {
			trayInitTimer = undefined;
			if (tray || quitting || !window || window.isDestroyed()) return;
			const windowIcon = nativeImage.createFromPath(join(appRoot, 'icons/128x128.png'));
			if (process.platform !== 'darwin') window.setIcon(windowIcon);
			trayIcons = {
				idle: windowIcon,
				music: nativeImage.createFromPath(join(appRoot, 'icons/tray-icon-music.png')),
				pomodoro: nativeImage.createFromPath(join(appRoot, 'icons/tray-icon-pomodoro.png')),
				both: nativeImage.createFromPath(join(appRoot, 'icons/tray-icon-both.png')),
			};
			try {
				tray = new Tray(trayIcons.idle);
				tray.setToolTip('Ômega Notes');
				tray.on('click', () => { if (window?.isVisible()) hide(); else show(); });
				refreshTray();
			} catch (error) {
				console.error('Tray unavailable:', error);
			}
		};
		window.once('ready-to-show', () => {
			if (quitting || !window || window.isDestroyed()) return;
			windowReadyToShow = true;
			show();
			trayInitTimer = setTimeout(initializeTray, 0);
		});

		if (process.platform === 'win32') process.env['OMEGA_WINDOWS_UPDATER'] = '1';
		const executable = development
			? process.env['OMEGA_BACKEND']
				? resolve(process.env['OMEGA_BACKEND'])
				: join(desktop, 'backend', `omega-core${process.platform === 'win32' ? '.exe' : ''}`)
			: join(process.resourcesPath, 'bin', `omega-core${process.platform === 'win32' ? '.exe' : ''}`);
		let backendReady = false;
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
				if (quitting) return;
				if (!backendReady) {
					startupFailed = true;
					dialog.showErrorBox('Ômega Notes', String(error));
					void quit();
					return;
				}
				if (window && !window.isDestroyed()) {
					dialog.showErrorBox('Ômega Notes', `O backend encerrou. Copie qualquer texto não salvo antes de reabrir o aplicativo.\n\n${error.message}`);
				}
			},
		);
		void backend.ready().then(() => { backendReady = true; }, () => {});

		try {
			const [commandList] = await Promise.all([
				readFile(join(appRoot, 'commands.json'), 'utf8').then(raw => JSON.parse(raw) as string[]),
				migrationReady,
			]);
			commands = new Set<string>(commandList);
			protocol.handle('omega-image', request => serveNoteImage(
				request,
				(vaultId, imageId) => backend!.invoke<string>('resolve_note_image_path', { vaultId, imageId }),
				devUrl ? pdfjsPackageRoot : join(desktop, 'frontend/dist'),
			));
			if (devUrl) await window.loadURL(devUrl); else await window.loadFile(join(desktop, 'frontend/dist/index.html'));
			return window;
		} catch (error) {
			if (!quitting && !startupFailed) dialog.showErrorBox('Ômega Notes', String(error));
			await quit();
			return undefined;
		}
	}).catch(async error => {
		if (!quitting && !startupFailed) dialog.showErrorBox('Ômega Notes', String(error));
		await quit();
		return undefined;
	});
}
