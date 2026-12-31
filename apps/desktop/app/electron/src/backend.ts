import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const MAX_MESSAGE = 256 * 1024 * 1024;

export type BackendMessage = Record<string, unknown>;
export type BackendEmit = (message: BackendMessage) => void;
export type BackendFailed = (error: Error) => void;

type PendingRequest = {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
	timeout: ReturnType<typeof setTimeout>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

export class Backend {
	#child: ChildProcessByStdio<Writable, Readable, Readable>;
	#pending = new Map<number, PendingRequest>();
	#nextId = 0;
	#stopping = false;
	#ready: Promise<void>;
	#exit: Promise<number | null>;
	#failure?: Error;
	#stderrTail = '';

	#exitError(code: number | null): Error {
		const status = code ?? 'signal';
		const details = this.#stderrTail.trim();
		return new Error(details ? `Backend exited (${status}): ${details}` : `Backend exited (${status})`);
	}

	constructor(
		executable: string,
		args: string[],
		emit: BackendEmit,
		failed: BackendFailed = console.error,
	) {
		this.#child = spawn(executable, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
		this.#exit = new Promise<number | null>(resolve => {
			this.#child.once('close', code => resolve(code));
		});
		this.#ready = new Promise<void>((resolve, reject) => {
			const startup = setTimeout(() => {
				fail(new Error('Backend startup timed out'));
				this.forceKill();
			}, 30_000);
			const decoder = new StringDecoder('utf8');
			let buffered = '';
			const fail = (error: Error) => {
				if (this.#failure) return;
				this.#failure = error;
				clearTimeout(startup);
				reject(error);
				for (const request of this.#pending.values()) {
					clearTimeout(request.timeout);
					request.reject(error);
				}
				this.#pending.clear();
				if (!this.#stopping) failed(error);
			};
			this.#child.on('error', fail);
			this.#child.on('close', code => fail(this.#exitError(code)));
			this.#child.stdin.on('error', fail);
			const stderrDecoder = new StringDecoder('utf8');
			this.#child.stderr.on('data', (bytes: Buffer) => {
				this.#stderrTail = (this.#stderrTail + stderrDecoder.write(bytes)).slice(-4096);
				try {
					if (process.stderr.writable) process.stderr.write(bytes);
				} catch {}
			});
			this.#child.stdout.on('data', (bytes: Buffer) => {
				buffered += decoder.write(bytes);
				if (buffered.length > MAX_MESSAGE) {
					buffered = '';
					fail(new Error('Backend response too large'));
					this.forceKill();
					return;
				}
				let start = 0;
				let index: number;
				while ((index = buffered.indexOf('\n', start)) >= 0) {
					const line = buffered.slice(start, index);
					start = index + 1;
					let parsed: unknown;
					try {
						parsed = JSON.parse(line);
					} catch {
						buffered = '';
						fail(new Error('Invalid backend response'));
						this.forceKill();
						return;
					}
					if (!isRecord(parsed)) continue;
					if (parsed['ready'] === true) {
						clearTimeout(startup);
						resolve();
					} else if (typeof parsed['event'] === 'string' || typeof parsed['channel'] === 'string') {
						emit(parsed);
					} else if (typeof parsed['id'] === 'number' && Number.isSafeInteger(parsed['id'])) {
						const request = this.#pending.get(parsed['id']);
						if (!request) continue;
						clearTimeout(request.timeout);
						this.#pending.delete(parsed['id']);
						if (typeof parsed['error'] === 'string') request.reject(new Error(parsed['error']));
						else request.resolve(parsed['result']);
					} else if (typeof parsed['protocolError'] === 'string' && parsed['protocolError']) {
						buffered = '';
						fail(new Error(parsed['protocolError']));
						this.forceKill();
						return;
					}
				}
				if (start > 0) buffered = buffered.slice(start);
			});
		});
		this.#ready.catch(() => {});
	}

	async ready(): Promise<void> {
		await this.#ready;
	}

	async invoke<T = unknown>(command: string, args: Record<string, unknown> = {}): Promise<T> {
		await this.#ready;
		if (this.#failure) throw this.#failure;
		if (this.#stopping) throw new Error('Backend is stopping');
		if (this.#pending.size >= 128) throw new Error('Too many backend requests');
		const id = ++this.#nextId;
		const message = JSON.stringify({ id, command, args }) + '\n';
		if (Buffer.byteLength(message) > MAX_MESSAGE) throw new Error('Backend request too large');
		return new Promise<T>((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.#pending.delete(id);
				reject(new Error(`Backend timeout: ${command}`));
			}, 15 * 60_000);
			this.#pending.set(id, {
				resolve: resolve as (value: unknown) => void,
				reject,
				timeout,
			});
			this.#child.stdin.write(message, error => {
				if (!error) return;
				clearTimeout(timeout);
				this.#pending.delete(id);
				reject(error);
			});
		});
	}

	forceKill(): void {
		if (this.#child.exitCode !== null || this.#child.killed) return;
		try {
			this.#child.kill('SIGKILL');
		} catch {
			try { this.#child.kill(); } catch {}
		}
	}

	async stop(): Promise<void> {
		if (this.#stopping) {
			await this.#exit;
			return;
		}
		this.#stopping = true;
		try { this.#child.stdin.end(); } catch {}
		const termTimer = setTimeout(() => {
			if (this.#child.exitCode === null) {
				try { this.#child.kill('SIGTERM'); } catch {}
			}
		}, 1500);
		const killTimer = setTimeout(() => this.forceKill(), 3500);
		await this.#exit;
		clearTimeout(termTimer);
		clearTimeout(killTimer);
	}
}
