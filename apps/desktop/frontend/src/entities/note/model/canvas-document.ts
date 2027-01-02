import type { NoteMediaSource } from "./note";

export const CANVAS_ELEMENT_TYPES = [
	"freedraw",
	"rectangle",
	"ellipse",
	"diamond",
	"line",
	"arrow",
	"text",
	"image",
	"audio",
	"video",
] as const;
export const CANVAS_STROKE_STYLES = ["solid", "dashed", "dotted"] as const;
export const CANVAS_FILL_STYLES = ["hachure", "solid", "cross-hatch", "dots"] as const;

export type CanvasElementType = (typeof CANVAS_ELEMENT_TYPES)[number];
export type CanvasStrokeStyle = (typeof CANVAS_STROKE_STYLES)[number];
export type CanvasFillStyle = (typeof CANVAS_FILL_STYLES)[number];
export type CanvasPoint = [number, number];
export type CanvasTextAlign = "left" | "center" | "right";

export type CanvasArrowBinding = {
	elementId: string;
	anchor: CanvasPoint;
};

export type CanvasElement = {
	id: string;
	type: CanvasElementType;
	x: number;
	y: number;
	width: number;
	height: number;
	rotation: number;
	stroke: string;
	fill: string;
	strokeWidth: number;
	strokeStyle: CanvasStrokeStyle;
	fillStyle: CanvasFillStyle;
	roughness: number;
	opacity: number;
	seed: number;
	points?: CanvasPoint[];
	pressures?: number[];
	text?: string;
	textAlign?: CanvasTextAlign;
	fontSize?: number;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
	strike?: boolean;
	textBox?: boolean;
	autoTextBox?: boolean;
	containerId?: string;
	imageId?: string;
	audioId?: string;
	videoId?: string;
	extension?: string;
	volume?: number;
	dataUrl?: string;
	locked?: boolean;
	startBinding?: CanvasArrowBinding;
	endBinding?: CanvasArrowBinding;
};

export type CanvasNoteDocument = {
	format: "omega-canvas";
	version: 1;
	background: string;
	grid: boolean;
	elements: CanvasElement[];
};

export type CanvasPointBounds = {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	width: number;
	height: number;
};

export const CANVAS_DEFAULT_BACKGROUND = "#18181a";
export const CANVAS_MAX_ELEMENTS = 2000;
export const CANVAS_MAX_POINTS = 5000;
export const CANVAS_MAX_TEXT_LENGTH = 4000;

const COORDINATE_LIMIT = 100000;
const ROTATION_LIMIT = 3600;
const MAX_SEED = 2147483647;
const MAX_DATA_URL_LENGTH = 16_000_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const AUDIO_EXTENSIONS = new Set(["aac", "flac", "m4a", "mp3", "oga", "ogg", "opus", "wav"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "ogv", "webm"]);

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNumberInRange = (value: unknown, min: number, max: number): value is number =>
	isFiniteNumber(value) && value >= min && value <= max;
const isIntegerInRange = (value: unknown, min: number, max: number): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

const decodeText = (value: unknown, min: number, max: number): string | null => {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
};

const fail = (): never => {
	throw Error("INVALID_CANVAS_DOCUMENT");
};

const decodePoints = (value: unknown): CanvasPoint[] => {
	if (!Array.isArray(value) || value.length > CANVAS_MAX_POINTS) return fail();
	return value.map((point) => {
		if (!Array.isArray(point) || point.length !== 2) return fail();
		const [x, y] = point;
		if (!isNumberInRange(x, -COORDINATE_LIMIT, COORDINATE_LIMIT)
			|| !isNumberInRange(y, -COORDINATE_LIMIT, COORDINATE_LIMIT)) return fail();
		return [x, y] as CanvasPoint;
	});
};

const decodePressures = (value: unknown): number[] => {
	if (!Array.isArray(value) || value.length > CANVAS_MAX_POINTS) return fail();
	return value.map((pressure) => {
		if (!isNumberInRange(pressure, 0, 1)) return fail();
		return pressure;
	});
};

const isMediaType = (type: CanvasElementType): boolean => type === "image" || type === "audio" || type === "video";
const isShapeType = (type: CanvasElementType): boolean =>
	type === "rectangle" || type === "ellipse" || type === "diamond";
const isBindableTargetType = (type: CanvasElementType): boolean => isShapeType(type) || type === "text";

const decodeArrowBinding = (value: unknown): CanvasArrowBinding => {
	if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
	const raw = value as Record<string, unknown>;
	const elementId = typeof raw.elementId === "string" ? raw.elementId.trim() : "";
	if (!UUID_PATTERN.test(elementId)) return fail();
	if (!Array.isArray(raw.anchor) || raw.anchor.length !== 2) return fail();
	const [anchorX, anchorY] = raw.anchor;
	if (!isNumberInRange(anchorX, 0, 1) || !isNumberInRange(anchorY, 0, 1)) return fail();
	return { elementId, anchor: [anchorX, anchorY] };
};

const decodeMediaExtension = (elementType: CanvasElementType, raw: unknown): string | undefined => {
	if (elementType === "image") return undefined;
	const extension = typeof raw === "string" ? raw.trim().toLowerCase() : "";
	const allowed = elementType === "audio" ? AUDIO_EXTENSIONS : VIDEO_EXTENSIONS;
	if (!extension || !allowed.has(extension)) return fail();
	return extension;
};

const decodeMediaId = (raw: unknown): string | undefined => {
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "string" || !UUID_PATTERN.test(raw)) return fail();
	return raw;
};

const decodeElement = (value: unknown): CanvasElement => {
	if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
	const raw = value as Record<string, unknown>;
	const id = typeof raw.id === "string" ? raw.id.trim() : "";
	if (!UUID_PATTERN.test(id)) return fail();
	if (typeof raw.type !== "string" || !CANVAS_ELEMENT_TYPES.includes(raw.type as CanvasElementType)) return fail();
	const type = raw.type as CanvasElementType;
	if (!isNumberInRange(raw.x, -COORDINATE_LIMIT, COORDINATE_LIMIT)
		|| !isNumberInRange(raw.y, -COORDINATE_LIMIT, COORDINATE_LIMIT)) return fail();
	const width = raw.width === undefined ? 0 : raw.width;
	const height = raw.height === undefined ? 0 : raw.height;
	const rotation = raw.rotation === undefined ? 0 : raw.rotation;
	if (!isNumberInRange(width, -COORDINATE_LIMIT, COORDINATE_LIMIT)
		|| !isNumberInRange(height, -COORDINATE_LIMIT, COORDINATE_LIMIT)
		|| !isNumberInRange(rotation, -ROTATION_LIMIT, ROTATION_LIMIT)) return fail();
	const stroke = raw.stroke === undefined ? "#f0f0f1" : decodeText(raw.stroke, 1, 32);
	const fill = raw.fill === undefined ? "transparent" : decodeText(raw.fill, 1, 32);
	if (!stroke || !fill) return fail();
	const strokeWidth = raw.strokeWidth === undefined ? 2 : raw.strokeWidth;
	const roughness = raw.roughness === undefined ? 1.4 : raw.roughness;
	if (!isNumberInRange(strokeWidth, 1, 32) || !isNumberInRange(roughness, 0, 4)) return fail();
	const strokeStyle = raw.strokeStyle === undefined ? "solid" : raw.strokeStyle;
	const fillStyle = raw.fillStyle === undefined ? "hachure" : raw.fillStyle;
	if (typeof strokeStyle !== "string" || !CANVAS_STROKE_STYLES.includes(strokeStyle as CanvasStrokeStyle)
		|| typeof fillStyle !== "string" || !CANVAS_FILL_STYLES.includes(fillStyle as CanvasFillStyle)) return fail();
	const opacity = raw.opacity === undefined ? 100 : raw.opacity;
	const seed = raw.seed === undefined ? 1 : raw.seed;
	if (!isIntegerInRange(opacity, 0, 100) || !isIntegerInRange(seed, 1, MAX_SEED)) return fail();

	const element: CanvasElement = {
		id,
		type,
		x: raw.x,
		y: raw.y,
		width,
		height,
		rotation,
		stroke,
		fill,
		strokeWidth,
		strokeStyle: strokeStyle as CanvasStrokeStyle,
		fillStyle: fillStyle as CanvasFillStyle,
		roughness,
		opacity,
		seed,
	};

	if (raw.points !== undefined && raw.points !== null) element.points = decodePoints(raw.points);
	if (raw.pressures !== undefined && raw.pressures !== null) element.pressures = decodePressures(raw.pressures);
	if (raw.text !== undefined && raw.text !== null) {
		if (typeof raw.text !== "string" || raw.text.length > CANVAS_MAX_TEXT_LENGTH) return fail();
		element.text = raw.text;
	}
	if (raw.textAlign !== undefined && raw.textAlign !== null) {
		if (type !== "text" || !["left", "center", "right"].includes(raw.textAlign as string)) return fail();
		element.textAlign = raw.textAlign as CanvasTextAlign;
	}
	if (raw.fontSize !== undefined && raw.fontSize !== null) {
		if (!isNumberInRange(raw.fontSize, 8, 128)) return fail();
		element.fontSize = raw.fontSize;
	}
	for (const key of ["bold", "italic", "underline", "strike"] as const) {
		const format = raw[key];
		if (format === undefined || format === null) continue;
		if (typeof format !== "boolean") return fail();
		if (format) element[key] = true;
	}
	if (raw.textBox !== undefined && raw.textBox !== null) {
		if (typeof raw.textBox !== "boolean") return fail();
		if (raw.textBox) element.textBox = true;
	}
	if (raw.autoTextBox !== undefined && raw.autoTextBox !== null) {
		if (typeof raw.autoTextBox !== "boolean" || (raw.autoTextBox && !element.textBox)) return fail();
		if (raw.autoTextBox) element.autoTextBox = true;
	}
	if (raw.containerId !== undefined && raw.containerId !== null) {
		if (typeof raw.containerId !== "string" || !UUID_PATTERN.test(raw.containerId) || type !== "text") return fail();
		element.containerId = raw.containerId;
	}
	if (raw.locked !== undefined && raw.locked !== null) {
		if (typeof raw.locked !== "boolean") return fail();
		if (raw.locked) element.locked = true;
	}
	for (const key of ["startBinding", "endBinding"] as const) {
		const binding = raw[key];
		if (binding === undefined || binding === null) continue;
		if (type !== "arrow") return fail();
		element[key] = decodeArrowBinding(binding);
	}

	if (isMediaType(type)) {
		if (!(width > 0 && height > 0)) return fail();
		const imageId = decodeMediaId(raw.imageId);
		const audioId = decodeMediaId(raw.audioId);
		const videoId = decodeMediaId(raw.videoId);
		const safeDataUrlPattern = type === "image"
			? /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|avif);base64,/i
			: type === "audio"
				? /^data:audio\/(?:mpeg|mp3|wav|ogg|webm|mp4|aac|flac|x-m4a);base64,/i
				: /^data:video\/(?:mp4|webm|ogg|quicktime|x-matroska);base64,/i;
		const dataUrl = raw.dataUrl === undefined || raw.dataUrl === null
			? undefined
			: typeof raw.dataUrl === "string" && safeDataUrlPattern.test(raw.dataUrl) && raw.dataUrl.length <= MAX_DATA_URL_LENGTH
				? raw.dataUrl
				: fail();
		if (imageId !== undefined) element.imageId = imageId;
		if (audioId !== undefined) element.audioId = audioId;
		if (videoId !== undefined) element.videoId = videoId;
		const extension = decodeMediaExtension(type, raw.extension);
		if (extension !== undefined) element.extension = extension;
		if (dataUrl !== undefined) element.dataUrl = dataUrl;
		if (type === "image" && !element.imageId && !element.dataUrl) return fail();
		if (type === "audio") {
			if (!element.audioId && !element.dataUrl) return fail();
			const volume = raw.volume === undefined ? 0.5 : raw.volume;
			if (!isNumberInRange(volume, 0, 1)) return fail();
			element.volume = volume;
		}
		if (type === "video" && !element.videoId && !element.dataUrl) return fail();
	}

	return element;
};

export function createEmptyCanvasDocument(): CanvasNoteDocument {
	return {
		format: "omega-canvas",
		version: 1,
		background: CANVAS_DEFAULT_BACKGROUND,
		grid: true,
		elements: [],
	};
}

export function decodeCanvasNoteDocument(value: unknown): CanvasNoteDocument {
	if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
	const raw = value as Record<string, unknown>;
	if (raw.format !== "omega-canvas") return fail();
	const version = raw.version === undefined ? 1 : raw.version;
	if (version !== 1) return fail();
	const background = raw.background === undefined ? CANVAS_DEFAULT_BACKGROUND : decodeText(raw.background, 1, 32);
	if (!background) return fail();
	const grid = raw.grid === undefined ? true : raw.grid;
	if (typeof grid !== "boolean") return fail();
	if (raw.elements !== undefined && !Array.isArray(raw.elements)) return fail();
	const rawElements = (raw.elements ?? []) as unknown[];
	if (rawElements.length > CANVAS_MAX_ELEMENTS) return fail();
	const ids = new Set<string>();
	const elements = rawElements.map((entry) => {
		const element = decodeElement(entry);
		if (ids.has(element.id)) return fail();
		ids.add(element.id);
		return element;
	});
	const byId = new Map(elements.map((element) => [element.id, element]));
	const assignedContainers = new Set<string>();
	for (const element of elements) {
		if (element.containerId) {
			const container = byId.get(element.containerId);
			if (element.type !== "text" || !container || !isShapeType(container.type) || assignedContainers.has(container.id)) return fail();
			assignedContainers.add(container.id);
		}
		for (const binding of [element.startBinding, element.endBinding]) {
			if (!binding) continue;
			const target = byId.get(binding.elementId);
			if (binding.elementId === element.id || !target || !isBindableTargetType(target.type)) return fail();
		}
	}
	return { format: "omega-canvas", version: 1, background, grid, elements };
}

export function cloneCanvasElements(elements: readonly CanvasElement[]): CanvasElement[] {
	return elements.map((element) => ({
		...element,
		...(element.points ? { points: element.points.map(([x, y]) => [x, y] as CanvasPoint) } : {}),
		...(element.pressures ? { pressures: [...element.pressures] } : {}),
		...(element.startBinding
			? { startBinding: { ...element.startBinding, anchor: [...element.startBinding.anchor] as CanvasPoint } }
			: {}),
		...(element.endBinding
			? { endBinding: { ...element.endBinding, anchor: [...element.endBinding.anchor] as CanvasPoint } }
			: {}),
	}));
}

export function cloneCanvasNoteDocument(document: CanvasNoteDocument): CanvasNoteDocument {
	return { ...document, elements: cloneCanvasElements(document.elements) };
}

export function canvasElementMediaSource(element: CanvasElement): NoteMediaSource | undefined {
	if (element.type === "image") {
		if (element.imageId) return { type: "image", imageId: element.imageId };
		if (element.dataUrl) return { type: "image", dataUrl: element.dataUrl };
		return undefined;
	}
	if (element.type === "audio") {
		if (element.audioId) return { type: "audio", audioId: element.audioId, extension: element.extension ?? "" };
		if (element.dataUrl) return { type: "audio", dataUrl: element.dataUrl, extension: element.extension ?? "" };
		return undefined;
	}
	if (element.type === "video") {
		if (element.videoId) return { type: "video", videoId: element.videoId, extension: element.extension ?? "" };
		if (element.dataUrl) return { type: "video", dataUrl: element.dataUrl, extension: element.extension ?? "" };
		return undefined;
	}
	return undefined;
}

export function removeCanvasMediaReference(
	document: CanvasNoteDocument,
	mediaType: "image" | "audio" | "video",
	mediaId: string,
): CanvasNoteDocument {
	const elements = document.elements.filter((element) => {
		if (mediaType === "image") return element.type !== "image" || element.imageId !== mediaId;
		if (mediaType === "audio") return element.type !== "audio" || element.audioId !== mediaId;
		return element.type !== "video" || element.videoId !== mediaId;
	});
	return elements.length === document.elements.length ? document : { ...document, elements };
}

export function computeCanvasPointsBounds(points: readonly CanvasPoint[]): CanvasPointBounds {
	if (points.length === 0) {
		return { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1 };
	}
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const [px, py] of points) {
		if (px < minX) minX = px;
		if (py < minY) minY = py;
		if (px > maxX) maxX = px;
		if (py > maxY) maxY = py;
	}
	return {
		minX,
		minY,
		maxX,
		maxY,
		width: Math.max(1, maxX - minX),
		height: Math.max(1, maxY - minY),
	};
}
