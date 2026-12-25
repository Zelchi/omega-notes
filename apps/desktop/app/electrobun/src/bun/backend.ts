import backendCommands from "../../../commands.json";

export const ALLOWED_BACKEND_COMMANDS: ReadonlySet<string> = new Set<string>(backendCommands as string[]);
export const MAX_MESSAGE_BYTES = 256 * 1024 * 1024;
export const MAX_PENDING_REQUESTS = 128;
export const REQUEST_TIMEOUT_MS = 15 * 60 * 1000;
export const STARTUP_TIMEOUT_MS = 30_000;
export const STOP_KILL_TIMEOUT_MS = 5_000;

export type BackendMessage = Record<string, unknown>;
export type BackendEmit = (message: BackendMessage) => void;
export type BackendFailed = (error: Error) => void;

type PendingRequest = {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
	timeout: ReturnType<typeof setTimeout>;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const errorMessage = (error: unknown, fallback: string): string => {
	if (error instanceof Error && error.message) return error.message;
	if (typeof error === "string" && error) return error;
	return fallback;
};

export class Backend {
	#child: ReturnType<typeof Bun.spawn>;
	#pending = new Map<number, PendingRequest>();
	#nextId = 0;
	#stopping = false;
	#ready: Promise<void>;
	#exit: Promise<unknown>;
	#failure?: Error;

	constructor(executable: string, args: string[], emit: BackendEmit, failed: BackendFailed = error => console.error(error)) {
		let child: ReturnType<typeof Bun.spawn>;
		try {
			child = Bun.spawn([executable, ...args], {
				stdin: "pipe",
				stdout: "pipe",
				stderr: "pipe",
				windowsHide: true,
			});
		} catch (error) {
			const failure = new Error(errorMessage(error, "Backend failed to start"));
			this.#failure = failure;
			this.#ready = Promise.reject(failure);
			this.#exit = Promise.resolve();
			this.#ready.catch(() => {});
			this.#child = undefined as unknown as ReturnType<typeof Bun.spawn>;
			return;
		}
		this.#child = child;
		this.#exit = Promise.resolve(child.exited).catch(() => undefined);
		this.#ready = new Promise<void>((resolve) => {
			const startup = setTimeout(() => {
				const failure = new Error("Backend startup timed out");
				this.#fail(failure, failed);
				try { child.kill(); } catch {}
			}, STARTUP_TIMEOUT_MS);

			const fail = (error: unknown) => {
				const failure = error instanceof Error ? error : new Error(errorMessage(error, "Backend failed"));
				clearTimeout(startup);
				this.#fail(failure, failed);
			};

			let stderrText = "";
			const stderrLoop = child.stderr && typeof child.stderr !== "number"
				? (async () => {
					try {
						const reader = (child.stderr as ReadableStream<Uint8Array>).getReader();
						const decoder = new TextDecoder("utf8");
						while (true) {
							const { done, value } = await reader.read();
							if (done) break;
							process.stderr.write(value);
							stderrText = (stderrText + decoder.decode(value, { stream: true })).slice(-16_384);
						}
						stderrText = (stderrText + decoder.decode()).slice(-16_384);
					} catch {}
				})()
				: Promise.resolve();
			const exitFailure = async (code: number | null | undefined) => {
				try { await stderrLoop; } catch {}
				const detail = stderrText.trim();
				fail(new Error(`Backend exited (${code ?? "signal"})${detail ? `: ${detail}` : ""}`));
			};

			const stdout = child.stdout;
			if (!stdout || typeof stdout === "number") {
				fail(new Error("Backend stdout unavailable"));
				return;
			}
			void (async () => {
				const decoder = new TextDecoder("utf8");
				let buffered = "";
				const reader = (stdout as ReadableStream<Uint8Array>).getReader();
				try {
					while (true) {
						const { done, value } = await reader.read();
						if (done) break;
						buffered += decoder.decode(value, { stream: true });
						if (Buffer.byteLength(buffered) > MAX_MESSAGE_BYTES) {
							fail(new Error("Backend response too large"));
							try { child.kill(); } catch {}
							return;
						}
						let index = buffered.indexOf("\n");
						while (index >= 0) {
							const line = buffered.slice(0, index);
							buffered = buffered.slice(index + 1);
							let message: unknown;
							try {
								message = JSON.parse(line);
							} catch {
								fail(new Error("Invalid backend response"));
								try { child.kill(); } catch {}
								return;
							}
							if (isRecord(message) && message.ready === true) {
								clearTimeout(startup);
								resolve();
							} else if (isRecord(message) && (typeof message.event === "string" || typeof message.channel === "string")) {
								emit(message);
							} else if (isRecord(message) && Number.isSafeInteger(message.id)) {
								const request = this.#pending.get(message.id as number);
								if (!request) {
									index = buffered.indexOf("\n");
									continue;
								}
								clearTimeout(request.timeout);
								this.#pending.delete(message.id as number);
								if (typeof message.error === "string") request.reject(new Error(message.error));
								else request.resolve(message.result);
							} else if (isRecord(message) && typeof message.protocolError === "string") {
								fail(new Error(message.protocolError));
								try { child.kill(); } catch {}
								return;
							}
							index = buffered.indexOf("\n");
						}
					}
				} catch (error) {
					fail(new Error(errorMessage(error, "Backend stdout failed")));
					return;
				}
				try {
					const code = await child.exited;
					if (!this.#stopping) await exitFailure(code);
				} catch (error) {
					fail(new Error(errorMessage(error, "Backend exited")));
				}
			})();

			void child.exited.then(code => {
				if (this.#stopping) return;
				void exitFailure(code);
			}).catch(error => fail(new Error(errorMessage(error, "Backend exited"))));
		});
		this.#ready.catch(() => {});
	}

	#fail(error: Error, failed: BackendFailed = error => console.error(error)) {
		if (this.#failure) return;
		this.#failure = error;
		for (const request of this.#pending.values()) {
			clearTimeout(request.timeout);
			request.reject(error);
		}
		this.#pending.clear();
		if (!this.#stopping) failed(error);
	}

	async ready(): Promise<void> {
		await this.#ready;
	}

	async invoke<T = unknown>(command: string, args: Record<string, unknown> = {}): Promise<T> {
		await this.#ready;
		if (this.#failure) throw this.#failure;
		if (this.#stopping) throw new Error("Backend is stopping");
		if (this.#pending.size >= MAX_PENDING_REQUESTS) throw new Error("Too many backend requests");
		const id = ++this.#nextId;
		const message = JSON.stringify({ id, command, args }) + "\n";
		if (Buffer.byteLength(message) > MAX_MESSAGE_BYTES) throw new Error("Backend request too large");
		const stdin = this.#child?.stdin;
		if (!stdin || typeof stdin === "number") throw new Error("Backend stdin unavailable");
		return new Promise<T>((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.#pending.delete(id);
				reject(new Error(`Backend timeout: ${command}`));
			}, REQUEST_TIMEOUT_MS);
			this.#pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timeout });
			void (async () => {
				try {
					stdin.write(message);
					await stdin.flush();
				} catch (error) {
					clearTimeout(timeout);
					this.#pending.delete(id);
					reject(new Error(errorMessage(error, "Backend write failed")));
				}
			})();
		});
	}

	async stop(): Promise<void> {
		if (this.#stopping) {
			await this.#exit;
			return;
		}
		this.#stopping = true;
		const stdin = this.#child?.stdin;
		if (stdin && typeof stdin !== "number") {
			try { await stdin.end(); } catch {}
		}
		const kill = setTimeout(() => {
			try { this.#child?.kill(); } catch {}
		}, STOP_KILL_TIMEOUT_MS);
		try {
			await this.#exit;
		} finally {
			clearTimeout(kill);
		}
	}
}
