import { Electroview } from "electrobun/view";
import type { DesktopApi } from "./desktop-contract";
import { setElectrobunMediaUrls } from "./desktop";

type InvokeParams = { command: string; args: Record<string, unknown> };
type MediaAssetsBootstrap = { imageBaseUrl: string; stageDropUrl: string };

type DesktopRPC = {
	bun: {
		requests: {
			invoke: { params: InvokeParams; response: unknown };
			get_image_base_url: { params: Record<string, never>; response: MediaAssetsBootstrap };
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

const toError = (value: unknown): Error => value instanceof Error ? value : new Error(typeof value === "string" ? value : String(value));

export type MediaAssetsBootstrapApi = {
	imageBaseUrl: string;
	stageDropUrl: string;
};

export const createElectrobunDesktopApi = (bootstrap: MediaAssetsBootstrapApi = { imageBaseUrl: "", stageDropUrl: "" }): { api: DesktopApi; stageDropUrl: string } => {
	const eventListeners = new Set<(name: string, payload: unknown) => void>();
	const channelListeners = new Set<(id: string, payload: unknown) => void>();
	const stagedPaths = new WeakMap<File, Promise<string>>();
	let stageDropUrl = bootstrap.stageDropUrl;

	const rpc = Electroview.defineRPC<DesktopRPC>({
		maxRequestTime: 15 * 60 * 1000,
		handlers: {
			requests: {},
			messages: {
				omegaEvent: ({ event, payload }: { event: string; payload: unknown }) => { for (const listener of eventListeners) listener(event, payload); },
				omegaChannel: ({ id, payload }: { id: string; payload: unknown }) => { for (const listener of channelListeners) listener(id, payload); },
			},
		},
	});
	new Electroview({ rpc });

	const invoke = async <T>(command: string, args: Record<string, unknown> = {}): Promise<T> => {
		try {
			return await rpc.request.invoke({ command, args }) as T;
		} catch (error) {
			throw toError(error);
		}
	};

	const stageFile = async (file: File): Promise<string> => {
		if (!stageDropUrl) throw new Error("FILE_PATH_UNAVAILABLE");
		const response = await fetch(`${stageDropUrl}?name=${encodeURIComponent(file.name || "drop.bin")}`, {
			method: "POST",
			headers: { "Content-Type": "application/octet-stream" },
			body: file,
		});
		if (!response.ok) throw new Error("FILE_PATH_UNAVAILABLE");
		const parsed = await response.json() as { path?: unknown };
		if (typeof parsed.path !== "string" || !parsed.path) throw new Error("FILE_PATH_UNAVAILABLE");
		return parsed.path;
	};

	const api: DesktopApi = {
		invoke,
		onEvent(callback) {
			eventListeners.add(callback);
			return () => { eventListeners.delete(callback); };
		},
		onChannel(callback) {
			channelListeners.add(callback);
			return () => { channelListeners.delete(callback); };
		},
		pathForFile(file) {
			const direct = (file as File & { path?: unknown }).path;
			if (typeof direct === "string" && direct) return direct;
			const pending = stagedPaths.get(file);
			if (pending) return pending;
			const next = stageFile(file).catch(error => {
				stagedPaths.delete(file);
				throw error;
			});
			stagedPaths.set(file, next);
			return next;
		},
	};
	return { api, stageDropUrl };
};

export const installElectrobunDesktopApi = async (): Promise<void> => {
	// Define the RPC first so we can bootstrap the loopback media URLs from the host.
	const eventListeners = new Set<(name: string, payload: unknown) => void>();
	const channelListeners = new Set<(id: string, payload: unknown) => void>();
	const rpc = Electroview.defineRPC<DesktopRPC>({
		maxRequestTime: 15 * 60 * 1000,
		handlers: {
			requests: {},
			messages: {
				omegaEvent: ({ event, payload }: { event: string; payload: unknown }) => { for (const listener of eventListeners) listener(event, payload); },
				omegaChannel: ({ id, payload }: { id: string; payload: unknown }) => { for (const listener of channelListeners) listener(id, payload); },
			},
		},
	});
	new Electroview({ rpc });
	const bootstrap = await rpc.request.get_image_base_url({}).catch(() => ({ imageBaseUrl: "", stageDropUrl: "" })) as MediaAssetsBootstrap;
	setElectrobunMediaUrls(bootstrap.imageBaseUrl, bootstrap.stageDropUrl);
	let stageDropUrl = bootstrap.stageDropUrl;
	const stagedPaths = new WeakMap<File, Promise<string>>();
	const invoke = async <T>(command: string, args: Record<string, unknown> = {}): Promise<T> => {
		try {
			return await rpc.request.invoke({ command, args }) as T;
		} catch (error) {
			throw toError(error);
		}
	};
	const stageFile = async (file: File): Promise<string> => {
		if (!stageDropUrl) throw new Error("FILE_PATH_UNAVAILABLE");
		const response = await fetch(`${stageDropUrl}?name=${encodeURIComponent(file.name || "drop.bin")}`, {
			method: "POST",
			headers: { "Content-Type": "application/octet-stream" },
			body: file,
		});
		if (!response.ok) throw new Error("FILE_PATH_UNAVAILABLE");
		const parsed = await response.json() as { path?: unknown };
		if (typeof parsed.path !== "string" || !parsed.path) throw new Error("FILE_PATH_UNAVAILABLE");
		return parsed.path;
	};
	const api: DesktopApi = {
		invoke,
		onEvent(callback) {
			eventListeners.add(callback);
			return () => { eventListeners.delete(callback); };
		},
		onChannel(callback) {
			channelListeners.add(callback);
			return () => { channelListeners.delete(callback); };
		},
		pathForFile(file) {
			const direct = (file as File & { path?: unknown }).path;
			if (typeof direct === "string" && direct) return direct;
			const pending = stagedPaths.get(file);
			if (pending) return pending;
			const next = stageFile(file).catch(error => {
				stagedPaths.delete(file);
				throw error;
			});
			stagedPaths.set(file, next);
			return next;
		},
	};
	// Keep stageDropUrl mutable for future host restarts if the bootstrap changes on reconnect.
	stageDropUrl = bootstrap.stageDropUrl;
	globalThis.window.omegaDesktop = api;
};
