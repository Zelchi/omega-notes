import { createEffect, createMemo, createSignal, createUniqueId, For, Index, lazy, onCleanup, onMount, Show, Suspense, type Component } from "solid-js";
import { Portal } from "solid-js/web";
import Button from "@/shared/ui/button";
import Icon from "@/shared/ui/icon";
import { cx } from "@/shared/lib/classes";
import type { TranslationKey } from "@/shared/lib/i18n";
import { createPresence } from "@/shared/lib/presence";
import { registerVisibilityAnimation } from "@/shared/ui/visibility-animation";
import { createUuidV7 } from "@/shared/lib/ids";
import { isDesktopRuntime } from "@/shared/lib/desktop";
import {
	listNoteMedia,
	CANVAS_MAX_TEXT_LENGTH,
	type CanvasElement,
	type CanvasNoteDocument,
	type NoteMediaType,
	type NoteSummary,
} from "@/entities/note";
import { onMediaFilesDropped } from "@/pages/notes/api/media.repository";
import type { ImportedMedia } from "@/pages/notes/model/media";
import { attachMediaFiles, clipboardImageFiles, importClipboardImages, importMediaPaths } from "@/pages/notes/model/media-import";
import { readNoteClipboard } from "@/pages/notes/ui/note-text-node/clipboard";
import { resolveNoteImageSource } from "@/pages/notes/model/note-image-url";
import { useMediaCatalogDialogController } from "@/pages/notes/ui/media-catalog-dialog/controller";
import { CanvasEngine } from "../../model/canvas-engine";
import {
	CANVAS_BACKGROUND_PALETTE,
	CANVAS_DEFAULT_FONT_SIZE,
	CANVAS_FILL_PALETTE,
	CANVAS_STROKE_PALETTE,
	DEFAULT_CANVAS_TOOL_STYLE,
	type CanvasCamera,
	type CanvasTextEditRequest,
	type CanvasTextFormat,
	type CanvasTool,
	type CanvasToolStyle,
} from "../../model/canvas-types";
import CanvasMediaNode from "./canvas-media-node";
import ColorMenu from "./color-menu";
import FontSizeMenu from "./font-size-menu";
import {
	BoldIcon,
	GridIcon,
	ItalicIcon,
	MoveDownIcon,
	MoveUpIcon,
	RedoIcon,
	RoughStyleIcon,
	StrikeIcon,
	StrokeWidthIcon,
	ToolIcon,
	UnderlineIcon,
	UndoIcon,
} from "./icons";
import { styles } from "./style.css.ts";

const MediaCatalogDialog = lazy(() => import("@/pages/notes/ui/media-catalog-dialog"));

type Props = {
	vaultId: string;
	noteId: string;
	noteTitle: string;
	document: CanvasNoteDocument;
	notes: NoteSummary[];
	mode: "edit" | "view";
	t: (key: TranslationKey) => string;
	onChange: (document: CanvasNoteDocument) => void;
	onDeleteMedia?: (mediaType: NoteMediaType, mediaId: string) => Promise<void>;
};

const TOOLS_BEFORE_SHAPES: readonly { id: CanvasTool; labelKey: TranslationKey; key: string }[] = [
	{ id: "select", labelKey: "canvasToolSelect", key: "V" },
	{ id: "freedraw", labelKey: "canvasToolFreedraw", key: "P" },
];

type CanvasShapeTool = Extract<CanvasTool, "rectangle" | "ellipse" | "diamond">;
type CanvasLockTool = Extract<CanvasTool, "lock" | "unlock">;

const SHAPE_TOOLS: readonly { id: CanvasShapeTool; labelKey: TranslationKey; key: string }[] = [
	{ id: "rectangle", labelKey: "canvasToolRectangle", key: "R" },
	{ id: "ellipse", labelKey: "canvasToolEllipse", key: "O" },
	{ id: "diamond", labelKey: "canvasToolDiamond", key: "D" },
];

const LOCK_TOOLS: readonly { id: CanvasLockTool; labelKey: TranslationKey; key: string }[] = [
	{ id: "lock", labelKey: "canvasContextLock", key: "K" },
	{ id: "unlock", labelKey: "canvasContextUnlock", key: "U" },
];

const TOOLS_AFTER_SHAPES: readonly { id: CanvasTool; labelKey: TranslationKey; key: string }[] = [
	{ id: "line", labelKey: "canvasToolLine", key: "L" },
	{ id: "arrow", labelKey: "canvasToolArrow", key: "A" },
	{ id: "text", labelKey: "canvasToolText", key: "T" },
	{ id: "eraser", labelKey: "canvasToolEraser", key: "E" },
];

const isShapeTool = (tool: CanvasTool): tool is CanvasShapeTool =>
	tool === "rectangle" || tool === "ellipse" || tool === "diamond";

const isCanvasShapeElement = (element: CanvasElement | undefined): element is CanvasElement & { type: CanvasShapeTool } =>
	Boolean(element && (element.type === "rectangle" || element.type === "ellipse" || element.type === "diamond"));

const isLockTool = (tool: CanvasTool): tool is CanvasLockTool =>
	tool === "lock" || tool === "unlock";

type ContextMenuState = { x: number; y: number; targetIds: string[]; anchorId: string };

const STROKE_WIDTHS = [2, 4, 7] as const;
const FONT_SIZE_MIN = 8;
const FONT_SIZE_MAX = 128;
const FONT_SIZE_OPTIONS = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 96] as const;
const normalizeFontSize = (value: number): number => Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(value)));

const TEXT_FORMATS: readonly { format: CanvasTextFormat; labelKey: TranslationKey; shortcut?: string }[] = [
	{ format: "bold", labelKey: "bold", shortcut: "Ctrl+B" },
	{ format: "italic", labelKey: "italic", shortcut: "Ctrl+I" },
	{ format: "underline", labelKey: "underline", shortcut: "Ctrl+U" },
	{ format: "strike", labelKey: "strikethrough" },
];

const textFormatIcons = {
	bold: BoldIcon,
	italic: ItalicIcon,
	underline: UnderlineIcon,
	strike: StrikeIcon,
} as const;

const createSeed = (): number => Math.floor(Math.random() * 2147483640) + 1;

const baseMediaElement = (
	type: "image" | "audio" | "video",
	x: number,
	y: number,
	width: number,
	height: number,
): CanvasElement => ({
	id: createUuidV7(),
	type,
	x,
	y,
	width,
	height,
	rotation: 0,
	stroke: "#f0f0f1",
	fill: "transparent",
	strokeWidth: 2,
	strokeStyle: "solid",
	fillStyle: "hachure",
	roughness: 0,
	opacity: 100,
	seed: createSeed(),
});

const CanvasNoteEditor: Component<Props> = (props) => {
	let hostRef: HTMLDivElement | undefined;
	let stageWrapRef: HTMLDivElement | undefined;
	let textareaRef: HTMLTextAreaElement | undefined;
	let engine: CanvasEngine | undefined;
	let disposed = false;
	let lastSerializedState = JSON.stringify(props.document);
	const mountedNoteId = props.noteId;
	const mountedVaultId = props.vaultId;

	const [activeTool, setActiveTool] = createSignal<CanvasTool>("select");
	const [shapeTool, setShapeTool] = createSignal<CanvasShapeTool>("rectangle");
	const [lockTool, setLockTool] = createSignal<CanvasLockTool>("lock");
	const [styleState, setStyleState] = createSignal<CanvasToolStyle>({ ...DEFAULT_CANVAS_TOOL_STYLE });
	const [selectedIds, setSelectedIds] = createSignal<string[]>([]);
	const [canUndo, setCanUndo] = createSignal(false);
	const [canRedo, setCanRedo] = createSignal(false);
	const [zoom, setZoom] = createSignal(1);
	const [camera, setCamera] = createSignal<CanvasCamera>({ x: 0, y: 0, zoom: 1 });
	const [textEdit, setTextEdit] = createSignal<CanvasTextEditRequest | null>(null);
	const [textDraft, setTextDraft] = createSignal("");
	const [pasteError, setPasteError] = createSignal(false);
	const [textLimitError, setTextLimitError] = createSignal(false);
	const [mediaImportError, setMediaImportError] = createSignal(false);
	const [catalogOpen, setCatalogOpen] = createSignal(false);
	const [contextMenu, setContextMenu] = createSignal<ContextMenuState | null>(null);
	const [shapePanelOpen, setShapePanelOpen] = createSignal(false);
	const [shapeSubbarLeft, setShapeSubbarLeft] = createSignal(0);
	const shapePanelId = createUniqueId();
	const [lockPanelOpen, setLockPanelOpen] = createSignal(false);
	const [lockSubbarLeft, setLockSubbarLeft] = createSignal(0);
	const lockPanelId = createUniqueId();
	const [marqueeActive, setMarqueeActive] = createSignal(false);
	const [lockPreviewIds, setLockPreviewIds] = createSignal<string[]>([]);
	let contextMenuRef: HTMLDivElement | undefined;
	let shapeButtonRef: HTMLButtonElement | undefined;
	let shapePanelRef: HTMLDivElement | undefined;
	let lockButtonRef: HTMLButtonElement | undefined;
	let lockPanelRef: HTMLDivElement | undefined;
	let pasteErrorTimer: ReturnType<typeof setTimeout> | undefined;
	let textLimitErrorTimer: ReturnType<typeof setTimeout> | undefined;
	let mediaImportErrorTimer: ReturnType<typeof setTimeout> | undefined;
	let lastEditTool: CanvasTool = "select";
	let suppressNextTextOpen = false;
	let textEditRecorded = false;

	const editable = () => props.mode === "edit";
	const shapePanel = createPresence(() => shapePanelOpen() && editable(), 220);
	const lockPanel = createPresence(() => lockPanelOpen() && editable(), 220);
	const currentShape = () => SHAPE_TOOLS.find((tool) => tool.id === shapeTool()) ?? SHAPE_TOOLS[0];
	const currentLock = () => LOCK_TOOLS.find((tool) => tool.id === lockTool()) ?? LOCK_TOOLS[0];

	const subbarLeftFor = (button: HTMLButtonElement | undefined): number | null => {
		const anchor = button?.offsetParent as HTMLElement | null;
		if (!button || !anchor) return null;
		const buttonRect = button.getBoundingClientRect();
		const anchorRect = anchor.getBoundingClientRect();
		return Math.round((buttonRect.left + buttonRect.width / 2 - anchorRect.left) * 10) / 10;
	};
	const updateShapeSubbarLeft = () => {
		const left = subbarLeftFor(shapeButtonRef);
		if (left !== null) setShapeSubbarLeft(left);
	};
	const updateLockSubbarLeft = () => {
		const left = subbarLeftFor(lockButtonRef);
		if (left !== null) setLockSubbarLeft(left);
	};
	const handleSubbarKeyDown = (event: KeyboardEvent) => {
		const container = event.currentTarget as HTMLDivElement | null;
		if (!container) return;
		const buttons = [...container.querySelectorAll("button")];
		const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
		let next: number;
		if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
		else if (event.key === "ArrowLeft") next = (index + buttons.length - 1) % buttons.length;
		else if (event.key === "Home") next = 0;
		else if (event.key === "End") next = buttons.length - 1;
		else return;
		event.preventDefault();
		buttons[next]?.focus();
	};
	const styleControlsActive = () => editable() && activeTool() !== "eraser" && !isLockTool(activeTool());
	const catalogPresence = createPresence(catalogOpen, 210);
	const mediaElements = createMemo(() =>
		props.document.elements.filter((element) => element.type === "image" || element.type === "audio" || element.type === "video"),
	);
	const selectedTextElements = createMemo(() => {
		const ids = new Set(selectedIds());
		return props.document.elements.filter((element) => element.type === "text" && ids.has(element.id));
	});
	const textControlsActive = () => editable() && (activeTool() === "text" || selectedTextElements().length > 0);
	const textFontSize = () => {
		const texts = selectedTextElements();
		if (texts.length > 0) return texts[0].fontSize ?? CANVAS_DEFAULT_FONT_SIZE;
		const current = textEdit();
		if (current) return current.fontSize;
		return styleState().fontSize;
	};
	const textFormatActive = (format: CanvasTextFormat) => {
		if (!editable()) return false;
		const texts = selectedTextElements();
		if (texts.length > 0) return texts.every((element) => element[format] === true);
		return styleState()[format];
	};
	const mediaInteractive = () => (!editable() || activeTool() === "select") && !marqueeActive();
	const showMediaActions = (id: string) => {
		const ids = selectedIds();
		return editable() && activeTool() === "select" && !marqueeActive() && ids.length === 1 && ids[0] === id;
	};
	const contextMenuTargets = createMemo(() => {
		const menu = contextMenu();
		if (!menu) return [];
		const ids = new Set(menu.targetIds);
		return props.document.elements.filter((element) => ids.has(element.id));
	});
	const contextMenuAnchor = () => props.document.elements.find((element) => element.id === contextMenu()?.anchorId);
	const canAddShapeToContextText = () => {
		const anchor = contextMenuAnchor();
		return editable() && anchor?.type === "text" && !anchor.containerId && !anchor.locked;
	};
	const canAddTextToContextShape = () => {
		const anchor = contextMenuAnchor();
		return editable() && isCanvasShapeElement(anchor) && !anchor.locked
			&& !props.document.elements.some((element) => element.type === "text" && element.containerId === anchor.id);
	};
	const contextMenuAllLocked = () => {
		const targets = contextMenuTargets();
		return targets.length > 0 && targets.every((element) => element.locked === true);
	};

	createEffect(() => {
		if (!contextMenu()) return;
		const closeOutside = (event: PointerEvent) => {
			if (event.target instanceof Node && contextMenuRef?.contains(event.target)) return;
			setContextMenu(null);
		};
		const closeKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			setContextMenu(null);
		};
		const close = () => setContextMenu(null);
		window.addEventListener("pointerdown", closeOutside, true);
		document.addEventListener("keydown", closeKey, true);
		window.addEventListener("resize", close);
		window.addEventListener("blur", close);
		onCleanup(() => {
			window.removeEventListener("pointerdown", closeOutside, true);
			document.removeEventListener("keydown", closeKey, true);
			window.removeEventListener("resize", close);
			window.removeEventListener("blur", close);
		});
	});

	createEffect(() => {
		if (!editable()) {
			setContextMenu(null);
			setShapePanelOpen(false);
			setLockPanelOpen(false);
		}
	});

	createEffect(() => {
		const shapeOpen = shapePanelOpen();
		const lockOpen = lockPanelOpen();
		if (!shapeOpen && !lockOpen) return;
		const update = () => {
			if (shapeOpen) updateShapeSubbarLeft();
			if (lockOpen) updateLockSubbarLeft();
		};
		update();
		window.addEventListener("resize", update);
		onCleanup(() => window.removeEventListener("resize", update));
	});

	createEffect(() => {
		if (!shapePanelOpen() && !lockPanelOpen()) return;
		const closeOutside = (event: PointerEvent) => {
			if (event.target instanceof Node && (
				shapeButtonRef?.contains(event.target) || shapePanelRef?.contains(event.target)
				|| lockButtonRef?.contains(event.target) || lockPanelRef?.contains(event.target)
			)) return;
			setShapePanelOpen(false);
			setLockPanelOpen(false);
		};
		document.addEventListener("pointerdown", closeOutside, true);
		onCleanup(() => document.removeEventListener("pointerdown", closeOutside, true));
	});

	onCleanup(() => {
		clearTimeout(pasteErrorTimer);
		clearTimeout(textLimitErrorTimer);
		clearTimeout(mediaImportErrorTimer);
		setMarqueeActive(false);
		const current = textEdit();
		if (current && engine && !disposed && props.noteId === mountedNoteId) {
			engine.commitTextEdit(current.elementId, current.worldX, current.worldY, textDraft(), current.fontSize, current.color, !textEditRecorded, current);
		}
		engine?.setEditingTextId(null);
		textEditRecorded = false;
		disposed = true;
		engine?.destroy();
		engine = undefined;
		textareaRef = undefined;
	});

	const selectTool = (tool: CanvasTool) => {
		if (!editable()) return;
		lastEditTool = tool;
		if (isShapeTool(tool)) setShapeTool(tool);
		if (isLockTool(tool)) setLockTool(tool);
		setActiveTool(tool);
		setShapePanelOpen(false);
		setLockPanelOpen(false);
		engine?.setTool(tool);
	};

	const updateStyle = (patch: Partial<CanvasToolStyle>) => {
		if (!editable()) return;
		const next = { ...styleState(), ...patch };
		setStyleState(next);
		engine?.setStyle(next);
		if (selectedIds().length > 0) engine?.patchSelectedElements(patch);
	};

	const withTextElementDimensions = (request: CanvasTextEditRequest): CanvasTextEditRequest => {
		const element = request.elementId
			? engine?.getState().elements.find((item) => item.id === request.elementId)
			: undefined;
		if (element?.type !== "text") return request;
		return {
			...request,
			textBox: element.textBox === true,
			width: element.width,
			height: element.height,
		};
	};

	const toggleTextFormat = (format: CanvasTextFormat) => {
		if (!editable() || !textControlsActive()) return;
		const next = !textFormatActive(format);
		const patch: Partial<CanvasToolStyle> = {};
		patch[format] = next;
		updateStyle(patch);
		const current = textEdit();
		if (current) {
			const request: CanvasTextEditRequest = { ...current };
			request[format] = next;
			setTextEdit(withTextElementDimensions(request));
		}
	};

	const setTextFontSize = (value: number): number | null => {
		if (!editable() || !textControlsActive()) return null;
		if (!Number.isFinite(value)) return null;
		const next = normalizeFontSize(value);
		updateStyle({ fontSize: next });
		const current = textEdit();
		if (current) {
			setTextEdit(withTextElementDimensions({ ...current, fontSize: next }));
		}
		return next;
	};

	const reportTextLimitError = () => {
		setTextLimitError(true);
		clearTimeout(textLimitErrorTimer);
		textLimitErrorTimer = setTimeout(() => setTextLimitError(false), 4000);
	};

	const updateTextDraft = (value: string) => {
		setTextDraft(value);
		const current = textEdit();
		if (!current || !editable() || !engine) return;
		const nextId = engine.commitTextEdit(
			current.elementId,
			current.worldX,
			current.worldY,
			value,
			current.fontSize,
			current.color,
			!textEditRecorded,
			current,
		);
		if (nextId !== null || current.elementId) textEditRecorded = true;
		const nextRequest = withTextElementDimensions({ ...current, elementId: nextId });
		if (
			nextId !== current.elementId
			|| nextRequest.width !== current.width
			|| nextRequest.height !== current.height
			|| nextRequest.textBox !== current.textBox
		) {
			setTextEdit(nextRequest);
		}
		if (nextId) {
			engine.setEditingTextId(nextId);
			engine.selectElement(nextId, false);
		} else if (current.elementId) {
			engine.setEditingTextId(null);
			engine.clearSelection();
		}
	};

	const commitTextEditor = () => {
		const current = textEdit();
		if (!current) return;
		setTextEdit(null);
		if (!editable() || props.noteId !== mountedNoteId) return;
		engine?.commitTextEdit(
			current.elementId,
			current.worldX,
			current.worldY,
			textDraft(),
			current.fontSize,
			current.color,
			!textEditRecorded,
			current,
		);
		engine?.setEditingTextId(null);
		textEditRecorded = false;
	};


	const screenToWorld = (clientX: number, clientY: number) => {
		const bounds = hostRef?.getBoundingClientRect();
		const current = camera();
		if (!bounds) return { x: 0, y: 0 };
		return {
			x: (clientX - bounds.left - current.x) / current.zoom,
			y: (clientY - bounds.top - current.y) / current.zoom,
		};
	};

	const viewportCenter = () => {
		const bounds = hostRef?.getBoundingClientRect();
		const current = camera();
		if (!bounds) return { x: 0, y: 0 };
		return {
			x: (bounds.width / 2 - current.x) / current.zoom,
			y: (bounds.height / 2 - current.y) / current.zoom,
		};
	};

	const canImport = () => !disposed && editable() && props.noteId === mountedNoteId && props.vaultId === mountedVaultId;

	const loadImageSize = (source: Extract<ImportedMedia, { type: "image" }>): Promise<{ width: number; height: number }> => {
		const key = "imageId" in source ? source.imageId : source.dataUrl;
		const url = resolveNoteImageSource(key, props.vaultId, isDesktopRuntime());
		if (!url) return Promise.resolve({ width: 360, height: 240 });
		return new Promise((resolve) => {
			const image = new Image();
			image.onload = () => resolve({
				width: image.naturalWidth || 360,
				height: image.naturalHeight || 240,
			});
			image.onerror = () => resolve({ width: 360, height: 240 });
			image.src = url;
		});
	};

	async function insertMedia(sources: ImportedMedia[], point?: { x: number; y: number }): Promise<void> {
		if (!sources.length || !canImport()) return;
		const center = point ?? viewportCenter();
		const elements: CanvasElement[] = [];
		let index = 0;
		for (const source of sources) {
			const offsetX = center.x + index * 20;
			const offsetY = center.y + index * 20;
			index += 1;
			if (source.type === "image") {
				const natural = await loadImageSize(source);
				const width = Math.min(360, Math.max(40, natural.width));
				const height = Math.max(1, (width / Math.max(1, natural.width)) * natural.height);
				elements.push({
					...baseMediaElement("image", offsetX - width / 2, offsetY - height / 2, Math.round(width * 10) / 10, Math.round(height * 10) / 10),
					...("imageId" in source ? { imageId: source.imageId } : { dataUrl: source.dataUrl }),
				});
			} else if (source.type === "audio") {
				elements.push({
					...baseMediaElement("audio", offsetX - 170, offsetY - 27, 340, 54),
					volume: 0.5,
					extension: source.extension,
					...("audioId" in source ? { audioId: source.audioId } : { dataUrl: source.dataUrl }),
				});
			} else {
				elements.push({
					...baseMediaElement("video", offsetX - 180, offsetY - 101.5, 360, 203),
					extension: source.extension,
					...("videoId" in source ? { videoId: source.videoId } : { dataUrl: source.dataUrl }),
				});
			}
		}
		if (!canImport() || !engine || !elements.length) return;
		engine.addElements(elements);
	}

	const reportMediaImportError = () => {
		if (disposed || !canImport()) return;
		setMediaImportError(true);
		clearTimeout(mediaImportErrorTimer);
		mediaImportErrorTimer = setTimeout(() => setMediaImportError(false), 4000);
	};

	async function importMedia(
		load: (canLoad: () => boolean) => Promise<ImportedMedia[]>,
		point?: { x: number; y: number },
	): Promise<void> {
		if (!canImport()) return;
		const sources = await load(canImport);
		if (canImport()) await insertMedia(sources, point);
	}

	async function importFiles(files: File[], point?: { x: number; y: number }): Promise<void> {
		setMediaImportError(false);
		await importMedia((canLoad) => attachMediaFiles(files, canLoad, reportMediaImportError), point);
	}

	async function importPaths(paths: string[], point?: { x: number; y: number }): Promise<void> {
		setMediaImportError(false);
		await importMedia((canLoad) => importMediaPaths(paths, canLoad, reportMediaImportError), point);
	}

	const pasteImages = (files: File[]) => {
		if (!editable() || disposed) return;
		setPasteError(false);
		const check = () => !disposed && editable() && props.noteId === mountedNoteId && props.vaultId === mountedVaultId;
		void importClipboardImages(files, check).then((sources) => {
			if (check()) void insertMedia(sources);
		}).catch((error) => {
			console.error(error);
			if (!check()) return;
			setPasteError(true);
			clearTimeout(pasteErrorTimer);
			pasteErrorTimer = setTimeout(() => setPasteError(false), 3000);
		});
	};

	const catalog = useMediaCatalogDialogController({
		get open() { return catalogPresence.present(); },
		vaultId: props.vaultId,
		currentNote: () => ({
			id: props.noteId,
			title: props.noteTitle,
			updatedAt: props.notes.find((note) => note.id === props.noteId)?.updatedAt ?? 0,
			document: props.document,
		}),
		notes: () => props.notes,
		loadMediaCatalog: listNoteMedia,
		t: props.t,
		onClose: () => setCatalogOpen(false),
		onSelect: (media) => { void insertMedia([media]); },
		onImportFiles: (files) => importFiles(files),
		onImportPaths: (paths) => importPaths(paths),
		onDeleteMedia: props.onDeleteMedia ?? (async () => { throw new Error("MEDIA_DELETE_UNAVAILABLE"); }),
	});

	const handleMediaTransform = (id: string, patch: Partial<CanvasElement>) => {
		if (!editable()) return;
		engine?.clearTransformPreview();
		engine?.updateElements(new Map([[id, patch]]));
	};

	const handleVideoAspect = (id: string, aspect: number) => {
		if (!editable() || !(aspect > 0)) return;
		const element = props.document.elements.find((item) => item.id === id);
		if (!element || element.type !== "video") return;
		const height = Math.max(1, Math.round((element.width / aspect) * 10) / 10);
		if (Math.abs(height - element.height) < 0.5) return;
		engine?.updateElements(new Map([[id, { height }]]), false);
	};

	const hitMediaAtClientPoint = (clientX: number, clientY: number): string | null => {
		const point = screenToWorld(clientX, clientY);
		const media = mediaElements();
		for (let index = media.length - 1; index >= 0; index -= 1) {
			const element = media[index];
			if (
				point.x >= element.x &&
				point.x <= element.x + element.width &&
				point.y >= element.y &&
				point.y <= element.y + element.height
			) return element.id;
		}
		return null;
	};

	const resolveContextTargetId = (fallbackId: string | null, clientX: number, clientY: number): string | null => {
		// Canvas elements are drawn above the media layer, so a shape/line/text under
		// the pointer must win over a media element that happens to sit beneath it.
		const sceneId = engine?.hitElementAtClientPoint(clientX, clientY, true) ?? null;
		return sceneId ?? hitMediaAtClientPoint(clientX, clientY) ?? fallbackId;
	};

	const openContextMenu = (elementId: string | null, clientX: number, clientY: number) => {
		if (!editable() || !engine) return;
		const resolvedId = resolveContextTargetId(elementId, clientX, clientY);
		if (!resolvedId) return;
		const target = props.document.elements.find((element) => element.id === resolvedId);
		if (!target) return;
		const locked = target.locked === true;
		if (!locked && !engine.getSelectedIds().includes(resolvedId)) engine.selectElement(resolvedId, false);
		const targetIds = locked ? [resolvedId] : engine.getSelectedIds();
		const x = Math.min(Math.max(8, clientX), Math.max(8, window.innerWidth - 204));
		const y = Math.min(Math.max(8, clientY), Math.max(8, window.innerHeight - 204));
		setContextMenu({ x, y, targetIds, anchorId: resolvedId });
	};

	const handleCanvasContextMenu = (event: MouseEvent) => {
		event.preventDefault();
		if (!editable()) return;
		const target = event.target;
		if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return;
		const id = resolveContextTargetId(null, event.clientX, event.clientY);
		if (!id) {
			setContextMenu(null);
			return;
		}
		openContextMenu(id, event.clientX, event.clientY);
	};

	const closeContextMenu = () => setContextMenu(null);

	const addShapeToContextText = () => {
		if (!canAddShapeToContextText()) return;
		engine?.addShapeToText(contextMenu()!.anchorId);
		closeContextMenu();
	};

	const addTextToContextShape = () => {
		if (!canAddTextToContextShape()) return;
		const anchorId = contextMenu()!.anchorId;
		closeContextMenu();
		engine?.addTextToShape(anchorId);
	};

	const deleteContextTargets = () => {
		if (!editable()) return;
		engine?.deleteElements(contextMenu()?.targetIds ?? [], true);
		closeContextMenu();
	};

	const toggleContextLock = () => {
		if (!editable()) return;
		const targetIds = contextMenu()?.targetIds ?? [];
		if (targetIds.length > 0) engine?.setElementsLocked(targetIds, !contextMenuAllLocked());
		closeContextMenu();
	};

	const moveContextLayer = (direction: 1 | -1) => {
		if (!editable()) return;
		engine?.moveSelectedLayer(direction, contextMenu()?.targetIds ?? [], true);
		closeContextMenu();
	};

	onMount(() => {
		if (!hostRef) return;
		const initial = props.document;
		lastSerializedState = JSON.stringify(initial);
		engine = new CanvasEngine(hostRef, {
			onStateChange: (next) => {
				if (disposed || props.noteId !== mountedNoteId || props.vaultId !== mountedVaultId) return;
				lastSerializedState = JSON.stringify(next);
				props.onChange(next);
			},
			onSelectionChange: (ids) => setSelectedIds(ids),
			onMarqueeChange: (active) => setMarqueeActive(active),
			onPanStart: () => {
				setShapePanelOpen(false);
				setLockPanelOpen(false);
			},
			onLockPreviewChange: (ids) => setLockPreviewIds(ids),
			onToolChange: (tool) => {
				if (isShapeTool(tool)) setShapeTool(tool);
				if (isLockTool(tool)) setLockTool(tool);
				setActiveTool(tool);
				if (editable()) lastEditTool = tool;
			},
			onCameraChange: (next) => {
				setCamera(next);
				setZoom(next.zoom);
			},
			onHistoryChange: (status) => {
				setCanUndo(status.canUndo);
				setCanRedo(status.canRedo);
			},
			onTextEditRequest: (request) => {
				if (!editable()) return;
				if (suppressNextTextOpen) {
					suppressNextTextOpen = false;
					return;
				}
				const maxLeft = Math.max(8, (hostRef?.clientWidth ?? 400) - 160);
				const maxTop = Math.max(8, (hostRef?.clientHeight ?? 300) - 48);
				textEditRecorded = false;
				setTextDraft(request.initialText);
				setTextEdit({
					...request,
					screenX: Math.min(Math.max(4, request.screenX), maxLeft),
					screenY: Math.min(Math.max(4, request.screenY), maxTop),
				});
				if (request.elementId) {
					engine?.setEditingTextId(request.elementId);
					engine?.selectElement(request.elementId, false);
				} else {
					engine?.setEditingTextId(null);
					engine?.clearSelection();
				}
				requestAnimationFrame(() => {
					if (!textareaRef) return;
					textareaRef.focus();
					if (request.elementId) textareaRef.select();
				});
			},
		});
		engine.setStyle(styleState());
		engine.setActive(true);
		engine.resetState(initial);
		engine.setCanEdit(editable());
		if (editable()) engine.setTool(activeTool());

		if (isDesktopRuntime()) {
			let activeListener = true;
			let stopListener: (() => void) | undefined;
			void onMediaFilesDropped(({ paths, x, y }) => {
				if (!editable() || !hostRef || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
				const bounds = hostRef.getBoundingClientRect();
				if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
				void importPaths(paths, screenToWorld(x, y)).catch(console.error);
			}).then((stop) => {
				if (activeListener) stopListener = stop;
				else stop();
			}).catch(console.error);
			onCleanup(() => {
				activeListener = false;
				stopListener?.();
			});
		} else {
			const stage = stageWrapRef;
			const onDragOver = (event: DragEvent) => {
				if (editable() && event.dataTransfer?.files.length) event.preventDefault();
			};
			const onDrop = (event: DragEvent) => {
				if (!editable() || !event.dataTransfer?.files.length) return;
				event.preventDefault();
				const files = [...event.dataTransfer.files];
				void importFiles(files, screenToWorld(event.clientX, event.clientY)).catch(console.error);
			};
			stage?.addEventListener("dragover", onDragOver);
			stage?.addEventListener("drop", onDrop);
			onCleanup(() => {
				stage?.removeEventListener("dragover", onDragOver);
				stage?.removeEventListener("drop", onDrop);
			});
		}

		const onPaste = (event: ClipboardEvent) => {
			if (!editable() || disposed) return;
			const target = event.target as HTMLElement | null;
			if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
			if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
			const files = clipboardImageFiles(event.clipboardData);
			if (files.length) {
				event.preventDefault();
				pasteImages(files);
				return;
			}
			const types = Array.from(event.clipboardData?.types ?? []);
			if (types.some((type) => type === "text/plain" || type === "text/html")) return;
			const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
			if (!clipboard?.read) return;
			void readNoteClipboard(clipboard, false, true).then((paste) => {
				if (paste.images.length) pasteImages(paste.images);
			}).catch(() => undefined);
		};
		const onOutsideTextPointerDown = (event: PointerEvent) => {
			if (!textEdit()) {
				if (suppressNextTextOpen) suppressNextTextOpen = false;
				return;
			}
			if (event.target instanceof Node && textareaRef?.contains(event.target)) return;
			if (event.target instanceof Element && event.target.closest("[data-omega-text-format]")) return;
			suppressNextTextOpen = true;
			commitTextEditor();
		};
		window.addEventListener("paste", onPaste);
		window.addEventListener("pointerdown", onOutsideTextPointerDown, true);
		onCleanup(() => {
			window.removeEventListener("paste", onPaste);
			window.removeEventListener("pointerdown", onOutsideTextPointerDown, true);
		});
	});

	createEffect(() => {
		const incoming = props.document;
		const serialized = JSON.stringify(incoming);
		if (serialized === lastSerializedState) return;
		lastSerializedState = serialized;
		engine?.setState(incoming, false);
	});

	createEffect(() => {
		const canEdit = editable();
		if (!engine) return;
		engine.setCanEdit(canEdit);
		if (canEdit) {
			engine.setTool(lastEditTool);
			if (isLockTool(lastEditTool)) setLockTool(lastEditTool);
			setActiveTool(lastEditTool);
		}
	});

	return (
		<div class={styles.root}>
			<div class={styles.leftToolbar}>
				<div class={styles.leftRow} role="toolbar" aria-label={props.t("canvasViewToolbar")}>
						<Button
							type="button"
							class={styles.leftButton}
							aria-label={props.t("canvasZoomOut")}
							title={props.t("canvasZoomOut")}
							onClick={() => engine?.zoomByStep(-1)}
						>
							−
						</Button>
						<Button
							type="button"
							class={cx(styles.leftButton, styles.leftZoomValue)}
							aria-label={props.t("canvasZoomReset")}
							title={props.t("canvasZoomReset")}
							onClick={() => engine?.resetCamera()}
						>
							{Math.round(zoom() * 10) * 10}%
						</Button>
						<Button
							type="button"
							class={styles.leftButton}
							aria-label={props.t("canvasZoomIn")}
							title={props.t("canvasZoomIn")}
							onClick={() => engine?.zoomByStep(1)}
						>
							+
						</Button>
						<Show when={editable()}>
							<span class={styles.divider} aria-hidden="true" />
							<Button
								type="button"
								class={styles.leftButton}
								aria-label={props.t("canvasUndo")}
							title={`${props.t("canvasUndo")} (Ctrl+Z)`}
							disabled={!canUndo()}
							onClick={() => engine?.undo()}
						>
							<UndoIcon />
						</Button>
						<Button
							type="button"
							class={styles.leftButton}
							aria-label={props.t("canvasRedo")}
							title={`${props.t("canvasRedo")} (Ctrl+Shift+Z)`}
							disabled={!canRedo()}
							onClick={() => engine?.redo()}
						>
							<RedoIcon />
						</Button>
						<span class={styles.divider} aria-hidden="true" />
						<Button
							type="button"
							class={cx(styles.leftButton, props.document.grid && styles.activeButton)}
							aria-label={props.t("canvasGridToggle")}
							aria-pressed={props.document.grid}
							title={props.t("canvasGridToggle")}
							onClick={() => engine?.setGrid(!props.document.grid)}
						>
							<GridIcon />
						</Button>
						<ColorMenu
							value={props.document.background}
							colors={CANVAS_BACKGROUND_PALETTE}
							label={props.t("canvasBackgroundColor")}
							customLabel={props.t("canvasCustomColor")}
							triggerClass={styles.leftColorTrigger}
							onChange={(color) => engine?.setBackground(color)}
						/>
						</Show>
					</div>
				</div>

				<Show when={editable()}>
				<div class={styles.toolbar} onKeyDown={(event) => {
					if (event.key !== "Escape") return;
					if (shapePanelOpen()) {
						event.preventDefault();
						event.stopPropagation();
						setShapePanelOpen(false);
						shapeButtonRef?.focus({ preventScroll: true });
					} else if (lockPanelOpen()) {
						event.preventDefault();
						event.stopPropagation();
						setLockPanelOpen(false);
						lockButtonRef?.focus({ preventScroll: true });
					}
				}}>
					<Show when={shapePanel.present()}>
						<div
							id={shapePanelId}
							ref={(element) => {
								shapePanelRef = element;
								registerVisibilityAnimation(element, shapePanel.exiting, "bar");
							}}
							class={styles.subbar}
							style={{ left: `${shapeSubbarLeft()}px` }}
							role="toolbar"
							aria-label={props.t("canvasToolShapes")}
							inert={shapePanel.exiting()}
							aria-hidden={shapePanel.exiting() || undefined}
							onKeyDown={handleSubbarKeyDown}
						>
							<For each={SHAPE_TOOLS}>
								{(tool) => {
									const label = () => props.t(tool.labelKey);
									return (
										<Button
											type="button"
											class={cx(styles.button, activeTool() === tool.id && styles.activeButton)}
											aria-label={label()}
											aria-pressed={activeTool() === tool.id}
											title={`${label()} (${tool.key})`}
											onClick={() => {
												selectTool(tool.id);
												shapeButtonRef?.focus({ preventScroll: true });
											}}
										>
											<ToolIcon tool={tool.id} />
										</Button>
									);
								}}
							</For>
						</div>
					</Show>
					<Show when={lockPanel.present()}>
						<div
							id={lockPanelId}
							ref={(element) => {
								lockPanelRef = element;
								registerVisibilityAnimation(element, lockPanel.exiting, "bar");
							}}
							class={styles.subbar}
							style={{ left: `${lockSubbarLeft()}px` }}
							role="toolbar"
							aria-label={props.t("canvasToolLock")}
							inert={lockPanel.exiting()}
							aria-hidden={lockPanel.exiting() || undefined}
							onKeyDown={handleSubbarKeyDown}
						>
							<For each={LOCK_TOOLS}>
								{(tool) => {
									const label = () => props.t(tool.labelKey);
									return (
										<Button
											type="button"
											class={cx(styles.button, activeTool() === tool.id && styles.activeButton)}
											aria-label={label()}
											aria-pressed={activeTool() === tool.id}
											title={`${label()} (${tool.key})`}
											onClick={() => {
												selectTool(tool.id);
												lockButtonRef?.focus({ preventScroll: true });
											}}
										>
											<ToolIcon tool={tool.id} />
										</Button>
									);
								}}
							</For>
						</div>
					</Show>
					<div class={styles.row} role="toolbar" aria-label={props.t("canvasToolbar")}>
						<For each={TOOLS_BEFORE_SHAPES}>
							{(tool) => {
								const label = () => props.t(tool.labelKey);
								return (
									<Button
										type="button"
										class={cx(styles.button, activeTool() === tool.id && styles.activeButton)}
										aria-label={label()}
										aria-pressed={activeTool() === tool.id}
										title={`${label()} (${tool.key})`}
										onClick={() => selectTool(tool.id)}
									>
										<ToolIcon tool={tool.id} />
									</Button>
								);
							}}
						</For>
						<Button
							ref={shapeButtonRef}
							type="button"
							class={cx(styles.button, isShapeTool(activeTool()) && styles.activeButton)}
							aria-label={props.t("canvasToolShapes")}
							aria-expanded={shapePanelOpen()}
							aria-controls={shapePanelId}
							title={`${props.t("canvasToolShapes")}: ${props.t(currentShape().labelKey)} (${currentShape().key})`}
							onClick={() => {
								if (shapePanelOpen()) {
									setShapePanelOpen(false);
									return;
								}
								selectTool(shapeTool());
								setShapePanelOpen(true);
							}}
							onKeyDown={(event) => {
								if (event.key !== "ArrowUp") return;
								event.preventDefault();
								selectTool(shapeTool());
								setShapePanelOpen(true);
								queueMicrotask(() => shapePanelRef?.querySelector<HTMLButtonElement>("button")?.focus());
							}}
						>
							<ToolIcon tool={shapeTool()} />
						</Button>
						<For each={TOOLS_AFTER_SHAPES}>
							{(tool) => {
								const label = () => props.t(tool.labelKey);
								return (
									<Button
										type="button"
										class={cx(styles.button, activeTool() === tool.id && styles.activeButton)}
										aria-label={label()}
										aria-pressed={activeTool() === tool.id}
										title={`${label()} (${tool.key})`}
										onClick={() => selectTool(tool.id)}
									>
										<ToolIcon tool={tool.id} />
									</Button>
								);
							}}
						</For>
						<Button
							ref={lockButtonRef}
							type="button"
							class={cx(styles.button, isLockTool(activeTool()) && styles.activeButton)}
							aria-label={props.t("canvasToolLock")}
							aria-expanded={lockPanelOpen()}
							aria-controls={lockPanelId}
							title={`${props.t("canvasToolLock")}: ${props.t(currentLock().labelKey)} (${currentLock().key})`}
							onClick={() => {
								if (lockPanelOpen()) {
									setLockPanelOpen(false);
									return;
								}
								selectTool(lockTool());
								setLockPanelOpen(true);
							}}
							onKeyDown={(event) => {
								if (event.key !== "ArrowUp") return;
								event.preventDefault();
								selectTool(lockTool());
								setLockPanelOpen(true);
								queueMicrotask(() => lockPanelRef?.querySelector<HTMLButtonElement>("button")?.focus());
							}}
						>
							<ToolIcon tool={lockTool()} />
						</Button>
						<Button
							type="button"
							class={styles.button}
							aria-label={props.t("attachMedia")}
							title={props.t("attachMedia")}
							onClick={() => setCatalogOpen(true)}
						>
							<Icon name="attachment" size={17} />
						</Button>
						<span class={styles.divider} aria-hidden="true" />
						<Button
							type="button"
							class={styles.button}
							disabled={!styleControlsActive()}
							aria-label={props.t("canvasStrokeWidth")}
							title={`${props.t("canvasStrokeWidth")}: ${styleState().strokeWidth}px`}
							onClick={() => {
								const currentIndex = STROKE_WIDTHS.indexOf(styleState().strokeWidth as (typeof STROKE_WIDTHS)[number]);
								const nextWidth = STROKE_WIDTHS[(currentIndex + 1) % STROKE_WIDTHS.length];
								updateStyle({ strokeWidth: nextWidth });
							}}
						>
							<StrokeWidthIcon weight={styleState().strokeWidth} />
						</Button>
						<Button
							type="button"
							class={styles.button}
							disabled={!styleControlsActive()}
							aria-label={styleState().roughness > 0.2 ? props.t("canvasRoughStyle") : props.t("canvasCleanStyle")}
							aria-pressed={styleState().roughness > 0.2}
							title={styleState().roughness > 0.2 ? props.t("canvasRoughStyle") : props.t("canvasCleanStyle")}
							onClick={() => updateStyle({ roughness: styleState().roughness > 0.2 ? 0 : 1.4 })}
						>
							<RoughStyleIcon rough={styleState().roughness > 0.2} />
						</Button>
						<ColorMenu
							value={styleState().stroke}
							colors={CANVAS_STROKE_PALETTE}
							label={props.t("canvasStrokeColor")}
							customLabel={props.t("canvasCustomColor")}
							disabled={!styleControlsActive()}
							onChange={(color) => updateStyle({ stroke: color })}
						/>
						<ColorMenu
							value={styleState().fill}
							colors={CANVAS_FILL_PALETTE}
							label={props.t("canvasFillColor")}
							customLabel={props.t("canvasCustomColor")}
							transparentLabel={props.t("canvasTransparent")}
							disabled={!styleControlsActive()}
							onChange={(color) => updateStyle({ fill: color })}
						/>
						<div
							class={cx(styles.textFormatGroup, textControlsActive() && styles.textFormatGroupOpen)}
							aria-hidden={!textControlsActive() || undefined}
							inert={!textControlsActive()}
							data-omega-text-format=""
						>
							<span class={styles.divider} aria-hidden="true" />
							<FontSizeMenu
								value={textFontSize()}
								options={FONT_SIZE_OPTIONS}
								label={props.t("canvasFontSize")}
								triggerClass={styles.fontSizeTrigger}
								disabled={!styleControlsActive()}
								onChange={(size) => setTextFontSize(size)}
							/>
							<For each={TEXT_FORMATS}>
								{(item) => {
									const label = () => props.t(item.labelKey);
									const FormatIcon = textFormatIcons[item.format];
									return (
										<Button
											type="button"
											class={cx(styles.button, textFormatActive(item.format) && styles.activeButton)}
											disabled={!styleControlsActive()}
											aria-label={label()}
											aria-pressed={textFormatActive(item.format)}
											title={item.shortcut ? `${label()} (${item.shortcut})` : label()}
											onMouseDown={(event) => event.preventDefault()}
											onClick={() => toggleTextFormat(item.format)}
										>
											<FormatIcon />
										</Button>
									);
								}}
							</For>
						</div>
					</div>
				</div>
				</Show>

			<div class={styles.stageWrap} ref={stageWrapRef} onContextMenu={handleCanvasContextMenu}>
				<div ref={hostRef} class={styles.stageHost} />

				<div
					class={styles.mediaLayer}
					style={{
						transform: `translate(${camera().x}px, ${camera().y}px) scale(${camera().zoom})`,
					}}
				>
					<Index each={mediaElements()}>
						{(element) => (
							<CanvasMediaNode
								vaultId={props.vaultId}
								element={element()}
								editable={editable()}
								tool={activeTool()}
								interactive={mediaInteractive()}
								selected={selectedIds().includes(element().id)}
								showActions={showMediaActions(element().id)}
								locked={element().locked === true}
								previewed={lockPreviewIds().includes(element().id)}
								zoom={camera().zoom}
								t={props.t}
								onSelect={(id, additive, clientX, clientY) => {
									if (typeof clientX === "number" && typeof clientY === "number") {
										return engine?.selectAtClientPoint(id, additive, clientX, clientY);
									}
									engine?.selectElement(id, additive);
									return undefined;
								}}
								onContextMenu={openContextMenu}
								onTransform={handleMediaTransform}
								onTransformPreview={(id, target) => engine?.previewElementTransform(id, target)}
								onTransformEnd={() => engine?.clearTransformPreview()}
								onVolumeChange={(id, volume) => engine?.updateElements(new Map([[id, { volume }]]), false)}
								onVideoAspect={handleVideoAspect}
								hasShapeAtPoint={(clientX, clientY) => Boolean(engine?.hitElementAtClientPoint(clientX, clientY))}
								onDelete={(id) => engine?.removeElement(id)}
							/>
						)}
					</Index>
				</div>

				<Show when={textEdit()}>
					{(request) => (
						<textarea
							ref={textareaRef}
							class={styles.textArea}
							value={textDraft()}
							maxLength={CANVAS_MAX_TEXT_LENGTH}
							spellcheck={false}
							style={{
								left: `${request().worldX * camera().zoom + camera().x}px`,
								top: `${request().worldY * camera().zoom + camera().y}px`,
								"caret-color": request().color,
								"font-size": `${Math.max(10, request().fontSize * camera().zoom)}px`,
								"font-weight": request().bold ? 700 : 400,
								"font-style": request().italic ? "italic" : "normal",
								"text-align": request().textAlign ?? "left",
								"text-decoration": [
									request().underline ? "underline" : "",
									request().strike ? "line-through" : "",
								].filter(Boolean).join(" ") || "none",
								padding: `${4 * camera().zoom}px`,
								"white-space": request().textBox ? "pre-wrap" : "pre",
								"overflow-wrap": request().textBox ? "break-word" : undefined,
								width: request().textBox && request().width !== undefined
									? `${Math.max(24, request().width ?? 0) * camera().zoom}px`
									: undefined,
								height: request().textBox && request().height !== undefined
									? `${Math.max(20, request().height ?? 0) * camera().zoom}px`
									: undefined,
								transform: request().rotation ? `rotate(${request().rotation}deg)` : undefined,
								"transform-origin": "0 0",
							}}
							onPointerDown={(event) => event.stopPropagation()}
							onMouseDown={(event) => event.stopPropagation()}
							onPaste={(event) => {
								const pastedText = event.clipboardData?.getData("text/plain") ?? "";
								const textarea = event.currentTarget;
								const nextLength = textarea.value.length - (textarea.selectionEnd - textarea.selectionStart) + pastedText.length;
								if (nextLength <= CANVAS_MAX_TEXT_LENGTH) return;
								event.preventDefault();
								reportTextLimitError();
							}}
							onInput={(event) => {
								const textarea = event.currentTarget;
								let value = textarea.value;
								if (value.length > CANVAS_MAX_TEXT_LENGTH) {
									value = value.slice(0, CANVAS_MAX_TEXT_LENGTH);
									textarea.value = value;
									reportTextLimitError();
								}
								updateTextDraft(value);
							}}
							onBlur={(event) => {
								const next = event.relatedTarget;
								if (next instanceof Element && next.closest("[data-omega-text-format]")) return;
								commitTextEditor();
							}}
							onKeyDown={(event) => {
								if ((event.ctrlKey || event.metaKey) && !event.altKey) {
									const key = event.key.toLowerCase();
									const format = key === "b" ? "bold" : key === "i" ? "italic" : key === "u" ? "underline" : null;
									if (format) {
										event.preventDefault();
										event.stopPropagation();
										toggleTextFormat(format);
										return;
									}
								}
								if (event.key === "Enter") {
									event.stopPropagation();
									return;
								}
								if (event.key === "Escape") {
									event.preventDefault();
									event.stopPropagation();
								}
							}}
						/>
					)}
				</Show>

				<Show when={pasteError()}>
					<p role="alert" class={styles.importError}>{props.t("pasteImageFailed")}</p>
				</Show>
				<Show when={textLimitError()}>
					<p role="alert" class={styles.importError}>{props.t("canvasTextLimitReached")}</p>
				</Show>
				<Show when={mediaImportError()}>
					<p role="alert" class={styles.importError}>{props.t("mediaImportFailed")}</p>
				</Show>
			</div>

			<Show when={catalogPresence.present()}>
				<Suspense fallback={null}>
					<MediaCatalogDialog
						open={catalogOpen()}
						exiting={catalogPresence.exiting()}
						catalog={catalog}
						t={props.t}
						onPasteImages={pasteImages}
					/>
				</Suspense>
			</Show>

			<Show when={contextMenu()}>
				{(menu) => (
					<Portal mount={document.querySelector("[data-omega-app-shell]") ?? document.body}>
						<div
							ref={contextMenuRef}
							class={styles.contextMenu}
							role="menu"
							style={{ left: `${menu().x}px`, top: `${menu().y}px` }}
							onContextMenu={(event) => event.preventDefault()}
						>
							<Show when={canAddShapeToContextText()}>
								<button type="button" role="menuitem" class={styles.contextMenuButton} onClick={addShapeToContextText}>
									<ToolIcon tool="rectangle" />
									<span>{props.t("canvasContextAddShape")}</span>
								</button>
							</Show>
							<Show when={canAddTextToContextShape()}>
								<button type="button" role="menuitem" class={styles.contextMenuButton} onClick={addTextToContextShape}>
									<ToolIcon tool="text" />
									<span>{props.t("canvasContextAddText")}</span>
								</button>
							</Show>
							<button
								type="button"
								role="menuitem"
								class={cx(styles.contextMenuButton, styles.contextMenuDanger)}
								disabled={!editable()}
								onClick={deleteContextTargets}
							>
								<Icon name="delete" size={15} />
								<span>{props.t("canvasContextDelete")}</span>
							</button>
							<button
								type="button"
								role="menuitem"
								class={styles.contextMenuButton}
								disabled={!editable()}
								onClick={toggleContextLock}
							>
								<Icon name={contextMenuAllLocked() ? "unlock" : "lock"} size={15} />
								<span>{props.t(contextMenuAllLocked() ? "canvasContextUnlock" : "canvasContextLock")}</span>
							</button>
							<button
								type="button"
								role="menuitem"
								class={styles.contextMenuButton}
								disabled={!editable()}
								onClick={() => moveContextLayer(1)}
							>
								<MoveUpIcon />
								<span>{props.t("canvasContextMoveUp")}</span>
							</button>
							<button
								type="button"
								role="menuitem"
								class={styles.contextMenuButton}
								disabled={!editable()}
								onClick={() => moveContextLayer(-1)}
							>
								<MoveDownIcon />
								<span>{props.t("canvasContextMoveDown")}</span>
							</button>
						</div>
					</Portal>
				)}
			</Show>
		</div>
	);
};

export default CanvasNoteEditor;
