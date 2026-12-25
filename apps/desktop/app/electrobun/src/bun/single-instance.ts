import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir, userInfo } from "node:os";

export type SingleInstanceOptions = {
	identifier?: string;
	socketPath?: string;
	lockPath?: string;
	platform?: string;
	onFocus?: () => void;
	defaultSocketPath?: () => string;
};

export type SingleInstanceLock = {
	acquired: boolean;
	socketPath?: string;
	close: () => Promise<void> | void;
};

const DEFAULT_IDENTIFIER = "com.omegastudy.app";

export const defaultUnixSocketPath = (identifier = DEFAULT_IDENTIFIER): string => {
	const runtime = process.env["XDG_RUNTIME_DIR"];
	const uid = (() => {
		try { return userInfo().uid; } catch { return 0; }
	})();
	if (runtime && runtime.length > 0) return join(runtime, `${identifier}.sock`);
	return join(tmpdir(), `omega-notes-${uid}.sock`);
};

export const defaultWindowsLockPath = (identifier = DEFAULT_IDENTIFIER): string => {
	const base = process.env["LOCALAPPDATA"] || join(process.env["USERPROFILE"] || tmpdir(), "AppData", "Local");
	return join(base, "Ômega Notes", `${identifier}.instance.lock`);
};

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const connectUnixAndNotify = async (path: string, message: string): Promise<boolean> => {
	if (!existsSync(path)) return false;
	return await new Promise<boolean>(resolve => {
		let settled = false;
		const finish = (ok: boolean) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(ok);
		};
		const timer = setTimeout(() => finish(false), 1000);
		try {
			const connecting = Bun.connect({
				unix: path,
				socket: {
					open(socket) {
						try {
							socket.write(message);
							socket.flush();
						} catch {}
						finish(true);
						setTimeout(() => { try { socket.end(); } catch {} }, 50);
					},
					data() {},
					close() { finish(true); },
					error() { finish(false); },
				},
			});
			if (connecting && typeof (connecting as Promise<unknown>).catch === "function") {
				(connecting as Promise<unknown>).catch(() => finish(false));
			}
		} catch {
			finish(false);
		}
	});
};

const connectTcpAndNotify = async (port: number, token: string): Promise<boolean> => {
	return await new Promise<boolean>(resolve => {
		let settled = false;
		const finish = (ok: boolean) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(ok);
		};
		const timer = setTimeout(() => finish(false), 1000);
		try {
			const connecting = Bun.connect({
				hostname: "127.0.0.1",
				port,
				socket: {
					open(socket) {
						try {
							socket.write(`SHOW ${token}\n`);
							socket.flush();
						} catch {}
						finish(true);
						setTimeout(() => { try { socket.end(); } catch {} }, 50);
					},
					data() {},
					close() { finish(true); },
					error() { finish(false); },
				},
			});
			if (connecting && typeof (connecting as Promise<unknown>).catch === "function") {
				(connecting as Promise<unknown>).catch(() => finish(false));
			}
		} catch {
			finish(false);
		}
	});
};

export const acquireSingleInstance = async (options: SingleInstanceOptions = {}): Promise<SingleInstanceLock> => {
	const identifier = options.identifier ?? DEFAULT_IDENTIFIER;
	const platform = options.platform ?? process.platform;
	const onFocus = options.onFocus ?? (() => {});
	if (platform === "win32") {
		const lockPath = options.lockPath ?? defaultWindowsLockPath(identifier);
		mkdirSync(dirname(lockPath), { recursive: true });
		if (existsSync(lockPath)) {
			try {
				const parsed = JSON.parse(readFileSync(lockPath, "utf8")) as { port?: unknown; token?: unknown };
				if (typeof parsed.port === "number" && typeof parsed.token === "string" && parsed.token.length > 0) {
					if (await connectTcpAndNotify(parsed.port, parsed.token)) {
						return { acquired: false, socketPath: lockPath, close: () => {} };
					}
				}
			} catch {}
			try { unlinkSync(lockPath); } catch {}
		}
		const token = randomUUID();
		const listener = Bun.listen({
			hostname: "127.0.0.1",
			port: 0,
			socket: {
				data(_socket, data) {
					const text = typeof data === "string" ? data : new TextDecoder().decode(data);
					if (text.includes(`SHOW ${token}`)) onFocus();
				},
				open() {},
				close() {},
				error() {},
			},
		});
		writeFileSync(lockPath, JSON.stringify({ port: listener.port, token, pid: process.pid }), { mode: 0o600 });
		let closed = false;
		return {
			acquired: true,
			socketPath: lockPath,
			close: () => {
				if (closed) return;
				closed = true;
				try { listener.stop(true); } catch {}
				try {
					const current = JSON.parse(readFileSync(lockPath, "utf8")) as { token?: unknown };
					if (current.token === token) unlinkSync(lockPath);
				} catch {}
			},
		};
	}
	const socketPath = options.socketPath ?? (options.defaultSocketPath ? options.defaultSocketPath() : defaultUnixSocketPath(identifier));
	mkdirSync(dirname(socketPath), { recursive: true });
	if (await connectUnixAndNotify(socketPath, "SHOW\n")) {
		return { acquired: false, socketPath, close: () => {} };
	}
	if (existsSync(socketPath)) {
		try { rmSync(socketPath, { force: true }); } catch {}
	}
	const listener = Bun.listen({
		unix: socketPath,
		socket: {
			data(_socket, data) {
				const text = typeof data === "string" ? data : new TextDecoder().decode(data);
				if (text.includes("SHOW")) onFocus();
			},
			open() {},
			close() {},
			error() {},
		},
	});
	try { chmodSync(socketPath, 0o600); } catch {}
	let closed = false;
	return {
		acquired: true,
		socketPath,
		close: () => {
			if (closed) return;
			closed = true;
			try { listener.stop(true); } catch {}
			try { if (existsSync(socketPath)) unlinkSync(socketPath); } catch {}
		},
	};
};

export const nextInstanceDelay = delay;
