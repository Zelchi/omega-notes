import { ApplicationMenu, BrowserView, BrowserWindow, Screen, Tray, Utils, app } from "electrobun/bun";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { ALLOWED_BACKEND_COMMANDS, Backend } from "./backend";
import { createMediaAssets, type MediaAssets } from "./media-assets";
import { acquireSingleInstance } from "./single-instance";
import { StorageMigration } from "./storage-migration";
import { TrayController, type TrayIconVariant } from "./tray";
import { installAndRelaunch, shouldRelaunchAfterInstall } from "./updater-install";

const COMMANDS = ALLOWED_BACKEND_COMMANDS;
const DEVELOPER_ID = "com.omegastudy.app";

type DesktopRPC = {
	bun: {
		requests: {
			invoke: { params: { command: string; args: Record<string, unknown> }; response: unknown };
			get_image_base_url: { params: Record<string, never>; response: { imageBaseUrl: string; stageDropUrl: string } };
		};
		messages: Record<string, never>;
	};
	webview: {
		requests: Record<string, never>;
		messages: {
			omegaEvent: { event: string; payload: unknown };
			omegaChannel: { id: string; payload: unknown };
		};
	};
};

const isPackagedFromMetadata = (): boolean => {
	const roots = [dirname(process.execPath), process.cwd(), dirname(import.meta.dir)];
	for (const base of roots) {
		for (const rel of ["../Resources/version.json", "Resources/version.json", "../../version.json"]) {
			const candidate = resolve(base, rel);
			if (!existsSync(candidate)) continue;
			try {
				const parsed = JSON.parse(readFileSync(candidate, "utf8")) as { channel?: unknown };
				if (parsed.channel === "stable" || parsed.channel === "canary") return true;
			} catch {}
		}
	}
	return false;
};

const packaged = app.isPackaged || isPackagedFromMetadata();
const development = !packaged || process.env["OMEGA_DEV"] === "1";
const devUrl = development ? process.env["OMEGA_DEV_URL"] : undefined;
const documentsDirectory = development && process.env["OMEGA_DEV_DOCUMENTS"]
	? resolve(process.env["OMEGA_DEV_DOCUMENTS"])
	: Utils.paths.documents;
const userDataDirectory = development && process.env["OMEGA_DEV_PROFILE"]
	? resolve(process.env["OMEGA_DEV_PROFILE"])
	: Utils.paths.userData;
const cacheDirectory = join(userDataDirectory, "cache");

const spawnDetached = (executable: string, args: string[] = []): void => {
	import("node:child_process").then(({ spawn }) => {
		const child = spawn(executable, args, { detached: true, stdio: "ignore" });
		child.unref();
	}).catch(error => console.error("Failed to relaunch:", error));
};

const resolveBackendExecutable = (): string => {
	if (process.env["OMEGA_BACKEND"]) return resolve(process.env["OMEGA_BACKEND"]);
	const name = `omega-notes-backend${process.platform === "win32" ? ".exe" : ""}`;
	const execDir = dirname(process.execPath);
	const moduleDir = dirname(import.meta.dir);
	const candidates = [
		resolve(execDir, "../Resources/app/bin", name),
		resolve(execDir, "Resources/app/bin", name),
		resolve(moduleDir, "../bin", name),
		join(process.cwd(), "bin", name),
		resolve(process.cwd(), "../Resources/app/bin", name),
		resolve(process.cwd(), "../../backend", name),
		resolve(process.cwd(), "omega-notes-backend", name),
	];
	for (const candidate of candidates) if (existsSync(candidate)) return candidate;
	return candidates[0]!;
};

const resolveIconDirectory = (): string => {
	const execDir = dirname(process.execPath);
	const moduleDir = dirname(import.meta.dir);
	const candidates = [
		resolve(execDir, "../Resources/app/icons"),
		resolve(execDir, "Resources/app/icons"),
		resolve(moduleDir, "../icons"),
		join(process.cwd(), "icons"),
		resolve(process.cwd(), "../Resources/app/icons"),
		resolve(process.cwd(), "../icons"),
	];
	for (const candidate of candidates) if (existsSync(join(candidate, "tray-icon-music.png"))) return candidate;
	return candidates[0]!;
};

const relaunchExecutable = (): string => {
	if (process.env["OMEGA_RELAUNCH_EXECUTABLE"]) return resolve(process.env["OMEGA_RELAUNCH_EXECUTABLE"]);
	for (const candidate of [
		"/opt/omega-notes/omega-notes",
		"/opt/Ômega Notes/omega-notes",
		process.argv0,
		process.execPath,
	]) {
		if (candidate && existsSync(candidate)) return candidate;
	}
	return process.argv0 || process.execPath;
};

const cleanupOldInstallers = async (): Promise<void> => {
	const directory = join(userDataDirectory, "updates");
	if (!existsSync(directory)) return;
	try {
		for (const name of await readdir(directory)) {
			await unlink(join(directory, name)).catch(() => {});
		}
	} catch {}
};

const main = async (): Promise<void> => {
	const instance = await acquireSingleInstance({
		identifier: DEVELOPER_ID,
		onFocus: () => { if (mainWindow) showWindow(); },
	});
	if (!instance.acquired) {
		process.exit(0);
		return;
	}

	await mkdir(cacheDirectory, { recursive: true });
	const migration = new StorageMigration({ argv: process.argv, dataDir: userDataDirectory });
	await migration.initialize();
	await cleanupOldInstallers();

	let mainWindow: BrowserWindow | undefined;
	let trayController: TrayController | undefined;
	let mediaAssets: MediaAssets | undefined;
	let backend: Backend | undefined;
	let quitting = false;
	let shutdownPromise: Promise<void> | undefined;
	let windowBackgroundColor = "#00000000";

	const emit = (event: string, payload: unknown): void => {
		const rpc = mainWindow?.webview?.rpc;
		(rpc as { send?: { omegaEvent?: (payload: unknown) => void } } | undefined)?.send?.omegaEvent?.({ event, payload });
	};
	const emitChannel = (id: string, payload: unknown): void => {
		const rpc = mainWindow?.webview?.rpc;
		(rpc as { send?: { omegaChannel?: (payload: unknown) => void } } | undefined)?.send?.omegaChannel?.({ id, payload });
	};
	const showWindow = (): void => {
		if (!mainWindow) return;
		if (mainWindow.isMinimized()) mainWindow.unminimize();
		mainWindow.show();
		trayController?.setVisible(true);
	};
	const hideWindow = (): void => {
		if (!mainWindow) return;
		mainWindow.hide();
		trayController?.setVisible(false);
	};
	const quit = (): Promise<void> => {
		if (shutdownPromise) return shutdownPromise;
		quitting = true;
		shutdownPromise = (async () => {
			await Promise.race([
				backend?.stop().catch(console.error),
				new Promise(resolve => setTimeout(resolve, 5000)),
			]);
			await mediaAssets?.stop().catch(console.error);
			trayController?.dispose();
			await instance.close();
			Utils.quit();
		})();
		return shutdownPromise;
	};

	const invoke = async (command: string, args: Record<string, unknown>): Promise<unknown> => {
		if (typeof command !== "string" || !args || typeof args !== "object" || Array.isArray(args)) throw new Error("Invalid desktop request");
		switch (command) {
			case "storage_import_snapshot": return migration.snapshot();
			case "storage_import_backup": return await migration.backup(args["snapshot"]);
			case "storage_import_complete": await migration.complete(); return undefined;
			case "get_image_base_url": return { imageBaseUrl: mediaAssets?.imageBaseUrl ?? "", stageDropUrl: mediaAssets?.stageDropUrl ?? "" };
			case "window_is_maximized": return mainWindow?.isMaximized() ?? false;
			case "window_axis_sizes": {
				if (!mainWindow) return null;
				const frame = mainWindow.getFrame();
				const displays = Screen.getAllDisplays();
				const centerX = frame.x + frame.width / 2, centerY = frame.y + frame.height / 2;
				const display = displays.find(item => centerX >= item.bounds.x && centerX <= item.bounds.x + item.bounds.width && centerY >= item.bounds.y && centerY <= item.bounds.y + item.bounds.height) ?? Screen.getPrimaryDisplay();
				return { width: frame.width, height: frame.height, workWidth: display.workArea.width, workHeight: display.workArea.height };
			}
			case "window_is_visible": return mainWindow?.isVisible() ?? false;
			case "window_toggle_maximize": if (mainWindow?.isMaximized()) mainWindow.unmaximize(); else mainWindow?.maximize(); return undefined;
			case "window_minimize": mainWindow?.minimize(); return undefined;
			case "window_close": mainWindow?.requestClose(); return undefined;
			case "window_destroy": await quit(); return undefined;
			case "hide_main_window": hideWindow(); return undefined;
			case "show_main_window": showWindow(); return undefined;
			case "exit_main_app": await quit(); return undefined;
			case "is_gnome_desktop": return process.platform === "linux" && /(^|:)gnome(?:-|:|$)/i.test(process.env["XDG_CURRENT_DESKTOP"] || "");
			case "set_window_background_color": {
				if (typeof args["color"] !== "string" || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(args["color"])) throw new Error("Invalid window color");
				windowBackgroundColor = args["color"].toUpperCase();
				mainWindow?.webview?.executeJavascript(`document.documentElement.style.backgroundColor = '${windowBackgroundColor}';`);
				return undefined;
			}
			case "configure_tray_menu": trayController?.configure(args); return undefined;
			case "dialog_confirm": {
				if (typeof args["message"] !== "string" || args["message"].length > 32_000) throw new Error("Invalid dialog message");
				const options = (args["options"] || {}) as Record<string, unknown>;
				const kind = options["kind"] === "error" ? "error" : options["kind"] === "warning" ? "warning" : "question";
				const result = await Utils.showMessageBox({
					type: kind,
					title: typeof options["title"] === "string" ? options["title"] : "Ômega Notes",
					message: args["message"],
					buttons: [String(options["okLabel"] || "OK"), String(options["cancelLabel"] || "Cancel")],
					defaultId: 0,
					cancelId: 1,
				});
				return result.response === 0;
			}
			case "dialog_open": {
				const options = (args["options"] || {}) as Record<string, unknown>;
				const filters = Array.isArray(options["filters"]) ? options["filters"] as Array<{ name?: unknown; extensions?: unknown }> : [];
				const extensions = filters
					.flatMap(filter => Array.isArray(filter?.extensions) ? filter.extensions : [])
					.filter((extension): extension is string => typeof extension === "string" && /^\w+$/.test(extension));
				const paths = await Utils.openFileDialog({
					startingFolder: Utils.paths.documents,
					allowedFileTypes: extensions.length ? [...new Set(extensions)].join(",") : "*",
					canChooseFiles: options["directory"] !== true,
					canChooseDirectory: options["directory"] === true,
					allowsMultipleSelection: options["multiple"] === true,
				});
				const chosen = paths.filter(path => typeof path === "string" && path.length > 0);
				if (chosen.length === 0) return null;
				return options["multiple"] === true ? chosen : chosen[0];
			}
			case "open_url": {
				if (typeof args["url"] !== "string" || args["url"].length > 16_384) throw new Error("Invalid external URL");
				const url = new URL(args["url"]);
				if (!["https:", "http:", "mailto:"].includes(url.protocol)) throw new Error("Unsupported external URL");
				Utils.openExternal(url.href);
				return undefined;
			}
			case "updater_ready": return !development && await backend!.invoke<boolean>(command, args);
			case "updater_install": {
				if (development) throw new Error("Updates require a packaged app");
				if (!shouldRelaunchAfterInstall()) {
					await backend!.invoke(command, args);
					await quit();
					return undefined;
				}
				await installAndRelaunch(
					() => backend!.invoke(command, args).then(() => undefined),
					() => spawnDetached(relaunchExecutable()),
					quit,
				);
				return undefined;
			}
			default:
				if (!COMMANDS.has(command)) throw new Error("Unknown desktop command");
				return await backend!.invoke(command, args);
		}
	};

	if (process.platform === "win32") process.env["OMEGA_WINDOWS_UPDATER"] = "1";
	const executable = resolveBackendExecutable();
	backend = new Backend(
		executable,
		[...(development ? ["--dev"] : []), "--documents-dir", documentsDirectory, "--cache-dir", cacheDirectory],
		message => {
			if (typeof message["event"] === "string") emit(message["event"], message["payload"]);
			else if (typeof message["channel"] === "string") emitChannel(message["channel"], message["payload"]);
		},
		error => {
			if (!quitting) Utils.showMessageBox({ type: "error", title: "Ômega Notes", message: "O backend encerrou. Copie qualquer texto não salvo antes de reabrir o aplicativo.", detail: error.message }).catch(() => {});
		},
	);
	await backend.ready();
	mediaAssets = createMediaAssets({
		resolveImagePath: (vaultId, imageId) => backend!.invoke<string>("resolve_note_image_path", { vaultId, imageId }),
		tempRoot: join(userDataDirectory, "staging"),
	});

	const rpc = BrowserView.defineRPC<DesktopRPC>({
		maxRequestTime: 15 * 60 * 1000,
		handlers: {
			requests: {
				invoke: async ({ command, args }) => await invoke(command, args),
				get_image_base_url: () => ({ imageBaseUrl: mediaAssets?.imageBaseUrl ?? "", stageDropUrl: mediaAssets?.stageDropUrl ?? "" }),
			},
			messages: {},
		},
	});

	const navigationRules = JSON.stringify(["^*", "views://mainview/*", "http://127.0.0.1:*/*"]);
	mainWindow = new BrowserWindow({
		title: "Ômega",
		url: devUrl || "views://mainview/index.html",
		rpc,
		frame: { width: 1000, height: 700 },
		titleBarStyle: process.platform === "linux" ? "hiddenInset" : "hidden",
		transparent: process.platform !== "linux",
		hidden: true,
		spellCheck: false,
		navigationRules,
	});
	ApplicationMenu.setApplicationMenu([]);
	mainWindow.on("will-close", (event: unknown) => {
		if (quitting) return;
		const target = event as { response?: { allow?: boolean } };
		if (target && typeof target === "object") target.response = { allow: false };
		emit("window-close-requested", null);
	});
	mainWindow.on("resize", () => emit("window-resized", null));
	mainWindow.on("move", () => emit("window-resized", null));
	mainWindow.webview.on("dom-ready", () => { if (!quitting) showWindow(); });
	mainWindow.webview.on("will-navigate", (event: unknown) => {
		const target = event as { data?: { detail?: unknown }; response?: { allow?: boolean } };
		if (!target || typeof target !== "object") return;
		const url = typeof target.data?.detail === "string" ? target.data.detail : "";
		const allowed = url.startsWith("views://mainview/")
			|| (Boolean(devUrl) && Boolean(url) && (() => {
				try { return new URL(url).origin === new URL(devUrl!).origin; } catch { return false; }
			})());
		target.response = { allow: allowed };
	});

	const iconDirectory = resolveIconDirectory();
	const icons: Record<TrayIconVariant, string> = {
		idle: join(iconDirectory, "tray-icon-idle.png"),
		music: join(iconDirectory, "tray-icon-music.png"),
		pomodoro: join(iconDirectory, "tray-icon-pomodoro.png"),
		both: join(iconDirectory, "tray-icon-both.png"),
	};
	// The idle icon is the app 128px icon in the existing Electron icon set.
	if (!existsSync(icons.idle)) icons.idle = join(iconDirectory, "128x128.png");
	try {
		const tray = new Tray({ title: "Ômega Notes", image: icons.idle, template: false, width: 22, height: 22 });
		trayController = new TrayController({
			tray,
			icons,
			emitAction: action => emit("omega-tray-action", action),
			toggleVisibility: () => {
				if (mainWindow?.isVisible()) hideWindow(); else showWindow();
			},
		});
		trayController.refresh();
	} catch (error) {
		console.error("Tray unavailable:", error);
	}

	const onSignal = () => { void quit(); };
	process.once("SIGTERM", onSignal);
	process.once("SIGINT", onSignal);
	void windowBackgroundColor;
};

main().catch(error => {
	console.error(error);
	Utils.showMessageBox({ type: "error", title: "Ômega Notes", message: String(error) }).catch(() => {});
	void Utils.quit();
});
