import { randomUUID } from "node:crypto";
import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { extname, join } from "node:path";
import { tmpdir } from "node:os";

export const MAX_DROP_BYTES = 512 * 1024 * 1024;

const isCanonicalUuid = (value: string): boolean =>
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);

const imageTypes: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	bmp: "image/bmp",
	avif: "image/avif",
};

const CORS_HEADERS: Record<string, string> = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type, X-Omega-Filename",
	"Access-Control-Max-Age": "600",
};

const textResponse = (status: number, message: string, extraHeaders: Record<string, string> = {}): Response =>
	new Response(message, {
		status,
		headers: {
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
			"Content-Type": "text/plain; charset=utf-8",
			...extraHeaders,
		},
	});

const safeDropName = (raw: string | null): string => {
	const fallback = "drop.bin";
	if (!raw) return fallback;
	let decoded = raw;
	try { decoded = decodeURIComponent(raw); } catch { return fallback; }
	const leaf = decoded.split(/[\\/]/).at(-1) ?? "";
	if (!leaf || leaf === "." || leaf === ".." || leaf.length > 180) return fallback;
	if (!/^[A-Za-z0-9._ -]+$/.test(leaf)) return fallback;
	return leaf.startsWith(".") ? fallback : leaf;
};

export type MediaAssetsOptions = {
	resolveImagePath: (vaultId: string, imageId: string) => Promise<string>;
	token?: string;
	tempRoot?: string;
	maxDropBytes?: number;
};

export type MediaAssets = {
	port: number;
	token: string;
	origin: string;
	imageBaseUrl: string;
	stageDropUrl: string;
	stop: () => Promise<void>;
	cleanup: () => Promise<void>;
};

export const createMediaAssets = ({ resolveImagePath, token = randomUUID(), tempRoot, maxDropBytes = MAX_DROP_BYTES }: MediaAssetsOptions): MediaAssets => {
	let stagedDirectory: string | undefined;
	const cleanup = async () => {
		if (stagedDirectory) {
			const directory = stagedDirectory;
			stagedDirectory = undefined;
			await rm(directory, { recursive: true, force: true }).catch(() => {});
		}
	};
	const ensureStagedDirectory = async (): Promise<string> => {
		if (!stagedDirectory) {
			const base = tempRoot ?? tmpdir();
			await mkdir(base, { recursive: true });
			stagedDirectory = await mkdtemp(join(base, "omega-notes-drop-"));
			await chmod(stagedDirectory, 0o700).catch(() => {});
		}
		return stagedDirectory;
	};

	const handleImage = async (vaultId: string, imageId: string): Promise<Response> => {
		if (!isCanonicalUuid(vaultId) || !isCanonicalUuid(imageId)) return textResponse(404, "Image unavailable");
		let imagePath: string;
		try {
			imagePath = await resolveImagePath(vaultId, imageId);
		} catch (error) {
			if (String(error).includes("NOTE_IMAGE_VAULT_CHANGED")) {
				return textResponse(403, "Vault changed", { "Access-Control-Allow-Origin": "*" });
			}
			return textResponse(404, "Image unavailable");
		}
		const extension = imagePath.split(".").at(-1)?.toLowerCase() ?? "";
		const contentType = imageTypes[extension];
		if (!contentType) return textResponse(404, "Image unavailable");
		try {
			const file = Bun.file(imagePath);
			if (!(await file.exists())) return textResponse(404, "Image unavailable");
			return new Response(file, {
				status: 200,
				headers: {
					"Content-Type": contentType,
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
					"Access-Control-Allow-Origin": "*",
				},
			});
		} catch {
			return textResponse(404, "Image unavailable");
		}
	};

	const handleStageDrop = async (request: Request, url: URL): Promise<Response> => {
		const requestedName = url.searchParams.get("name") ?? request.headers.get("x-omega-filename");
		const directory = await ensureStagedDirectory();
		const fileName = `${randomUUID()}-${safeDropName(requestedName)}`;
		const destination = join(directory, fileName);
		const body = request.body;
		if (!body) return textResponse(400, "Missing file body", CORS_HEADERS);
		const writer = createWriteStream(destination, { flags: "wx", mode: 0o600 });
		let written = 0;
		const reader = body.getReader();
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				written += value.byteLength;
				if (written > maxDropBytes) {
					reader.cancel().catch(() => {});
					writer.destroy();
					await rm(destination, { force: true }).catch(() => {});
					return textResponse(413, "File too large", CORS_HEADERS);
				}
				if (!writer.write(value)) await new Promise<void>(resolve => writer.once("drain", resolve));
			}
			await new Promise<void>((resolve, reject) => {
				writer.once("error", reject);
				writer.end(() => resolve());
			});
		} catch (error) {
			writer.destroy();
			await rm(destination, { force: true }).catch(() => {});
			return textResponse(500, error instanceof Error ? error.message : "Staging failed", CORS_HEADERS);
		}
		return new Response(JSON.stringify({ path: destination, size: written }), {
			status: 200,
			headers: {
				"Content-Type": "application/json",
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
				...CORS_HEADERS,
			},
		});
	};

	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(request: Request): Promise<Response> {
			const url = new URL(request.url);
			const segments = url.pathname.split("/").filter(Boolean);
			if (segments[0] === "image") {
				if (request.method === "OPTIONS") {
					if (segments.length !== 4 || segments[1] !== token) return textResponse(404, "Image unavailable");
					return new Response(null, { status: 204, headers: CORS_HEADERS });
				}
				if (request.method !== "GET") return textResponse(405, "Method not allowed", CORS_HEADERS);
				if (segments.length !== 4 || segments[1] !== token) return textResponse(404, "Image unavailable");
				return await handleImage(segments[2], segments[3]);
			}
			if (segments[0] === "stage-drop") {
				if (request.method === "OPTIONS") {
					if (segments.length !== 2 || segments[1] !== token) return textResponse(404, "Upload unavailable");
					return new Response(null, { status: 204, headers: CORS_HEADERS });
				}
				if (request.method !== "POST") return textResponse(405, "Method not allowed", CORS_HEADERS);
				if (segments.length !== 2 || segments[1] !== token) return textResponse(404, "Upload unavailable");
				return await handleStageDrop(request, url);
			}
			return textResponse(404, "Not found");
		},
	});
	const port = server.port;
	if (!port) throw new Error("Media assets server failed to bind");
	const origin = `http://127.0.0.1:${port}`;
	return {
		port,
		token,
		origin,
		imageBaseUrl: `${origin}/image/${token}`,
		stageDropUrl: `${origin}/stage-drop/${token}`,
		stop: async () => {
			server?.stop(true);
			await cleanup();
		},
		cleanup,
	};
};

export const fileExtension = (path: string): string => extname(path).toLowerCase();
