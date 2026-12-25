import { createSignal, onCleanup, onMount, type Accessor } from "solid-js";
import type { Update } from "../api/updates.repository";

type Status = "idle" | "checking" | "current" | "available" | "downloading" | "installing" | "failed" | "unavailable";

export const UPDATE_RECHECK_INTERVAL_MS = 30 * 60 * 1000;

export const useUpdatesController = (beforeInstall: () => Promise<boolean>, canInstall: Accessor<boolean>) => {
	const [status, setStatus] = createSignal<Status>("idle");
	const [version, setVersion] = createSignal("");
	const [progress, setProgress] = createSignal<number>();
	let update: Update | undefined;
	let active = true;
	let busy = false;
	let downloadedUpdate: Update | undefined;
	let noticeTimeout: ReturnType<typeof setTimeout> | undefined;

	const install = async () => {
		if (busy || !update || !active || !canInstall()) return;
		busy = true;
		const candidate = update;
		try {
			setStatus("downloading");
			setProgress(0);
			let downloaded = 0;
			let total: number | undefined;
			const repository = await import("../api/updates.repository");
			if (!active) return;
			if (downloadedUpdate !== candidate) await repository.downloadUpdate(candidate, (event) => {
				if (!active) return;
				if (event.event === "Started") { total = event.data.contentLength; setProgress(0); }
				else if (event.event === "Progress") {
					downloaded += event.data.chunkLength;
					if (total) setProgress(Math.min(100, Math.floor(downloaded / total * 100)));
				} else if (event.event === "Finished") setProgress(100);
			});
			if (!active) return;
			downloadedUpdate = candidate;
			setProgress(100);
			if (!canInstall()) { setStatus("available"); setProgress(undefined); return; }
			setStatus("installing");
			if (!(await beforeInstall())) throw new Error("UPDATE_SAVE_FAILED");
			if (!active) return;
			await repository.installUpdate(candidate);
		} catch (error) {
			console.error(error);
			if (active) setStatus("failed");
		} finally {
			busy = false;
		}
	};

	const check = async (options: { silent?: boolean } = {}): Promise<Update | null> => {
		if (busy || !active) return null;
		busy = true;
		clearTimeout(noticeTimeout);
		if (!options.silent) setStatus("checking");
		try {
			const repository = await import("../api/updates.repository");
			if (!active) return null;
			if (!(await repository.updatesConfigured())) {
				if (active && !options.silent) {
					setStatus("unavailable");
					noticeTimeout = setTimeout(() => { if (active) setStatus("idle"); }, 2_000);
				}
				return null;
			}
			const candidate = await repository.checkForUpdates();
			if (!active) return null;

			update = candidate ?? undefined;
			downloadedUpdate = undefined;
			setVersion(candidate?.version ?? "");
			setStatus(candidate ? "available" : "current");
			return candidate;
		} catch (error) {
			console.error(error);
			if (active && !options.silent) setStatus("failed");
			return null;
		} finally {
			busy = false;
		}
	};

	const runUpdateAction = async (installAfterCheck: boolean): Promise<void> => {
		if (busy || !active) return;
		if (status() === "available") {
			await install();
			return;
		}
		const candidate = await check();
		if (!installAfterCheck || !active || !candidate) return;
		if (status() === "available") await install();
	};

	const activate = () => runUpdateAction(false);
	const requestUpdate = () => runUpdateAction(true);

	onMount(() => {
		if (!import.meta.env?.PROD) return;
		const FOCUS_RECHECK_COOLDOWN_MS = 5 * 60_000;
		let lastRecheckAt = 0;
		const refresh = () => {
			if (!active || busy) return;
			const current = status();
			if (current === "available" || current === "downloading" || current === "installing") return;
			lastRecheckAt = Date.now();
			void check({ silent: true });
		};
		const refreshOnFocus = () => {
			if (Date.now() - lastRecheckAt < FOCUS_RECHECK_COOLDOWN_MS) return;
			refresh();
		};
		const initialCheck = () => {
			if (status() === "idle") {
				lastRecheckAt = Date.now();
				void check();
			}
		};
		const idleWindow = window as Window & {
			requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
			cancelIdleCallback?: (handle: number) => void;
		};
		if (idleWindow.requestIdleCallback) {
			const handle = idleWindow.requestIdleCallback(initialCheck, { timeout: 4_000 });
			onCleanup(() => idleWindow.cancelIdleCallback?.(handle));
		} else {
			const timer = setTimeout(initialCheck, 1_200);
			onCleanup(() => clearTimeout(timer));
		}
		const interval = setInterval(refresh, UPDATE_RECHECK_INTERVAL_MS);
		const onFocus = () => refreshOnFocus();
		const onVisibilityChange = () => {
			if (document.visibilityState === "visible") refreshOnFocus();
		};
		window.addEventListener("focus", onFocus);
		document.addEventListener("visibilitychange", onVisibilityChange);
		onCleanup(() => {
			clearInterval(interval);
			window.removeEventListener("focus", onFocus);
			document.removeEventListener("visibilitychange", onVisibilityChange);
		});
	});
	onCleanup(() => {
		active = false;
		clearTimeout(noticeTimeout);
	});

	return {
		status, version, progress,
		installing: () => status() === "installing",
		busy: () => ["checking", "downloading", "installing"].includes(status()),
		activate,
		requestUpdate,
	};
};

export type UpdatesController = ReturnType<typeof useUpdatesController>;
