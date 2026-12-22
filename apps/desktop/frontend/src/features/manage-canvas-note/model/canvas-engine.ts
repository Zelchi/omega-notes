import {
	CANVAS_MAX_ELEMENTS,
	CANVAS_MAX_POINTS,
	type CanvasElement,
	type CanvasNoteDocument,
	type CanvasPoint,
	computeCanvasPointsBounds,
	createEmptyCanvasDocument,
} from "@/entities/note";
import Konva from "konva/lib/Core";
import { Rect } from "konva/lib/shapes/Rect";
import { Text as KonvaText } from "konva/lib/shapes/Text";
import { Transformer } from "konva/lib/shapes/Transformer";
import { Group } from "konva/lib/Group";
import { CanvasHistory } from "./canvas-history";
import {
	renderCanvasElementHit,
	renderCanvasElementScene,
} from "./rough-renderer";
import {
	type CanvasCamera,
	type CanvasElementPatch,
	type CanvasEngineCallbacks,
	type CanvasTool,
	type CanvasToolStyle,
	DEFAULT_CANVAS_TOOL_STYLE,
} from "./canvas-types";

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.1;
const ZOOM_ANIMATION_MS = 180;
const GRID_SPACING = 28;
const TEXT_PADDING = 4;
const MIN_TEXT_BOX_WIDTH = 24;
const MIN_TEXT_BOX_HEIGHT = 20;
const TEXT_FONT_FAMILY = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

const createElementId = (): string => {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
		return crypto.randomUUID();
	}
	return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
};

const createSeed = (): number => Math.floor(Math.random() * 2147483640) + 1;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const snapZoom = (value: number): number => clamp(Math.round(value * 10) / 10, MIN_ZOOM, MAX_ZOOM);

const TEXT_ONLY_PATCH_KEYS = ["fontSize", "bold", "italic", "underline", "strike"] as const;

const textFontStyle = (value: { bold?: boolean; italic?: boolean }): string => {
	const parts: string[] = [];
	if (value.italic) parts.push("italic");
	if (value.bold) parts.push("bold");
	return parts.length ? parts.join(" ") : "normal";
};

const textDecoration = (value: { underline?: boolean; strike?: boolean }): string => {
	const parts: string[] = [];
	if (value.underline) parts.push("underline");
	if (value.strike) parts.push("line-through");
	return parts.join(" ");
};

const roundTenth = (value: number): number => Math.round(value * 10) / 10;

const measureTextLayout = (
	text: string,
	fontSize: number,
	style: { bold?: boolean; italic?: boolean },
	boxWidth?: number,
): { width: number; height: number } => {
	const node = new KonvaText({
		text,
		fontSize,
		fontFamily: TEXT_FONT_FAMILY,
		fontStyle: textFontStyle(style),
		width: boxWidth,
		height: undefined,
		wrap: "word",
		padding: TEXT_PADDING,
	});
	const measuredHeight = Math.max(1, roundTenth(node.getHeight()));
	if (boxWidth !== undefined) {
		return {
			width: Math.max(MIN_TEXT_BOX_WIDTH, roundTenth(boxWidth)),
			height: Math.max(MIN_TEXT_BOX_HEIGHT, measuredHeight),
		};
	}
	return {
		width: Math.max(1, roundTenth(node.getWidth())),
		height: measuredHeight,
	};
};

const cursorValue = (tool: CanvasTool, panning: boolean, spacePressed: boolean): string => {
	if (panning) return "grabbing";
	if (spacePressed) return "grab";
	if (tool === "select") return "default";
	if (tool === "text") return "text";
	if (tool === "eraser") return "cell";
	return "crosshair";
};

export class CanvasEngine {
	private container: HTMLElement;
	private stage: Konva.Stage;
	private gridLayer: Konva.Layer;
	private sceneLayer: Konva.Layer;
	private overlayLayer: Konva.Layer;
	private transformer: Transformer;
	private marqueeRect: Rect;
	private previewShape: Konva.Shape;
	private resizeObserver: ResizeObserver;

	private state: CanvasNoteDocument = createEmptyCanvasDocument();
	private tool: CanvasTool = "select";
	private style: CanvasToolStyle = { ...DEFAULT_CANVAS_TOOL_STYLE };
	private camera: CanvasCamera = { x: 0, y: 0, zoom: 1 };
	private zoomTarget = 1;
	private zoomFrame: number | null = null;
	private zoomDestination: CanvasCamera | null = null;
	private active = false;
	private canEdit = true;
	private callbacks: CanvasEngineCallbacks;

	private history = new CanvasHistory();
	private elementMap = new Map<string, CanvasElement>();
	private nodeMap = new Map<string, Konva.Shape | KonvaText | Group>();
	private selectedIds = new Set<string>();

	private draftElement: CanvasElement | null = null;
	private draftOrigin: CanvasPoint = [0, 0];
	private marqueeStart: CanvasPoint | null = null;
	private isPanning = false;
	private spacePressed = false;
	private panLastPointer: CanvasPoint = [0, 0];
	private rightPanPointerId: number | null = null;
	private rightPanLast: CanvasPoint | null = null;
	private rightPanStart: CanvasPoint | null = null;
	private rightPanMoved = false;
	private rightPanSawContextMenu = false;
	private activePanButton: 1 | 2 | null = null;
	private suppressContextMenu = false;
	private suppressContextMenuTimer: number | undefined;
	private eventRoot: HTMLElement | null = null;
	private forwardingMouse = false;
	private previewMediaId: string | null = null;
	private previewBaseElements: CanvasElement[] | null = null;
	private previewAttachedIds = new Set<string>();
	private editingTextId: string | null = null;
	private isErasing = false;
	private eraseLastPointer: CanvasPoint | null = null;
	private pendingEraseIds = new Set<string>();
	private textPointerDown: CanvasPoint | null = null;
	private pendingTextClick: { id: string; startX: number; startY: number; time: number } | null = null;
	private lastTextClick: { id: string; time: number } | null = null;
	private destroyed = false;

	constructor(container: HTMLElement, callbacks: CanvasEngineCallbacks = {}) {
		this.container = container;
		this.callbacks = callbacks;

		const width = Math.max(1, container.clientWidth);
		const height = Math.max(1, container.clientHeight);

		this.stage = new Konva.Stage({
			container: container as HTMLDivElement,
			width,
			height,
		});

		this.gridLayer = new Konva.Layer({ listening: false });
		this.sceneLayer = new Konva.Layer();
		this.overlayLayer = new Konva.Layer();

		const gridShape = new Konva.Shape({
			listening: false,
			sceneFunc: (ctx) => {
				if (!this.state.grid) return;
				const nativeCtx = ctx._context;
				const stageWidth = this.stage.width();
				const stageHeight = this.stage.height();
				const step = GRID_SPACING * this.camera.zoom;
				if (step < 8) return;

				const offsetX = ((this.camera.x % step) + step) % step;
				const offsetY = ((this.camera.y % step) + step) % step;

				nativeCtx.save();
				nativeCtx.fillStyle = "rgba(255, 255, 255, 0.085)";
				const radius = this.camera.zoom >= 0.75 ? 1.1 : 0.85;
				for (let x = offsetX; x < stageWidth; x += step) {
					for (let y = offsetY; y < stageHeight; y += step) {
						nativeCtx.fillRect(x - radius * 0.5, y - radius * 0.5, radius, radius);
					}
				}
				nativeCtx.restore();
			},
		});
		this.gridLayer.add(gridShape);

		this.previewShape = new Konva.Shape({
			listening: false,
			visible: false,
			sceneFunc: (ctx) => {
				if (!this.draftElement) return;
				renderCanvasElementScene(ctx, this.draftElement);
			},
		});

		this.marqueeRect = new Rect({
			visible: false,
			listening: false,
			fill: "rgba(240, 240, 241, 0.08)",
			stroke: "#f0f0f1",
			strokeWidth: 1,
			dash: [4, 4],
		});

		this.transformer = new Transformer({
			anchorCornerRadius: 0,
			anchorSize: 8,
			anchorStroke: "#f0f0f1",
			anchorFill: "#171719",
			anchorStrokeWidth: 1,
			borderStroke: "#f0f0f1",
			borderStrokeWidth: 1,
			borderDash: [4, 4],
			rotateAnchorOffset: 24,
			ignoreStroke: true,
			keepRatio: false,
			shouldOverdrawWholeArea: true,
			padding: 4,
			boundBoxFunc: (oldBox, newBox) => {
				if (this.hasSelectedTextNode()) {
					if (newBox.width < MIN_TEXT_BOX_WIDTH || newBox.height < MIN_TEXT_BOX_HEIGHT) return oldBox;
					return newBox;
				}
				if (Math.abs(newBox.width) < 8 || Math.abs(newBox.height) < 8) return oldBox;
				return newBox;
			},
		});

		this.overlayLayer.add(this.previewShape, this.marqueeRect, this.transformer);
		this.stage.add(this.gridLayer, this.sceneLayer, this.overlayLayer);

		this.bindStageEvents();
		this.bindWindowEvents();
		this.bindForwardedStageEvents();

		this.resizeObserver = new ResizeObserver(() => this.handleResize());
		this.resizeObserver.observe(this.container);
		this.updateCursor();
		this.emitHistoryStatus();
	}

	setActive(active: boolean): void {
		if (this.active === active) return;
		this.active = active;
		if (!active) {
			this.finishActivePointerInteractions();
			this.clearSelection();
		}
	}

	setCanEdit(canEdit: boolean): void {
		if (this.canEdit === canEdit) return;
		this.canEdit = canEdit;
		if (!canEdit) {
			this.finishActivePointerInteractions();
			this.clearSelection();
		}
		this.syncDraggability();
		this.updateCursor();
	}

	resetState(nextState: CanvasNoteDocument): void {
		this.state = {
			...nextState,
			elements: nextState.elements.map((element) => ({ ...element })),
		};
		this.history.reset(this.state.elements);
		this.applyBackgroundStyle();
		this.syncNodes();
		this.pruneSelection();
		this.gridLayer.batchDraw();
		this.emitHistoryStatus();
	}

	setState(nextState: CanvasNoteDocument, recordHistory = false): void {
		this.state = {
			...nextState,
			elements: nextState.elements.map((element) => ({ ...element })),
		};
		if (recordHistory) this.history.push(this.state.elements);
		else this.history.syncExternal(this.state.elements);
		this.applyBackgroundStyle();
		this.syncNodes();
		this.pruneSelection();
		this.gridLayer.batchDraw();
		this.emitHistoryStatus();
	}

	getState(): CanvasNoteDocument {
		return this.state;
	}

	setTool(tool: CanvasTool): void {
		if (!this.canEdit || this.tool === tool) return;
		this.tool = tool;
		if (tool === "text") {
			let changed = false;
			for (const id of [...this.selectedIds]) {
				if (this.elementMap.get(id)?.type !== "text") {
					this.selectedIds.delete(id);
					changed = true;
				}
			}
			if (changed) {
				this.callbacks.onSelectionChange?.([...this.selectedIds]);
			}
		} else if (tool !== "select") {
			this.clearSelection();
		}
		this.syncDraggability();
		this.syncTransformer();
		this.updateCursor();
		this.callbacks.onToolChange?.(tool);
	}

	getTool(): CanvasTool {
		return this.tool;
	}

	setStyle(patch: Partial<CanvasToolStyle>): void {
		this.style = { ...this.style, ...patch };
	}

	getStyle(): CanvasToolStyle {
		return this.style;
	}

	setGrid(grid: boolean): void {
		if (!this.canEdit || this.state.grid === grid) return;
		this.state = { ...this.state, grid };
		this.gridLayer.batchDraw();
		this.callbacks.onStateChange?.(this.state);
	}

	setBackground(background: string): void {
		if (!this.canEdit || this.state.background === background) return;
		this.state = { ...this.state, background };
		this.applyBackgroundStyle();
		this.callbacks.onStateChange?.(this.state);
	}

	patchSelectedElements(patch: CanvasElementPatch): void {
		if (!this.canEdit || this.selectedIds.size === 0) return;
		let changed = false;
		const nextElements = this.state.elements.map((element) => {
			if (!this.selectedIds.has(element.id) || element.locked) return element;
			const nextPatch: CanvasElementPatch = { ...patch };
			if (element.type !== "text") {
				for (const key of TEXT_ONLY_PATCH_KEYS) delete nextPatch[key];
			}
			if (Object.keys(nextPatch).length === 0) return element;
			changed = true;
			const nextElement = { ...element, ...nextPatch };
			if (
				element.type === "text" &&
				(nextPatch.fontSize !== undefined || nextPatch.bold !== undefined || nextPatch.italic !== undefined)
			) {
				const nextFontSize = nextPatch.fontSize ?? element.fontSize ?? 22;
				const nextBold = nextPatch.bold ?? element.bold;
				const nextItalic = nextPatch.italic ?? element.italic;
				if (element.textBox) {
					const width = Math.max(MIN_TEXT_BOX_WIDTH, element.width);
					const previousContentHeight = measureTextLayout(
						element.text ?? "",
						element.fontSize ?? 22,
						element,
						width,
					).height;
					const nextContentHeight = measureTextLayout(
						element.text ?? "",
						nextFontSize,
						{ bold: nextBold, italic: nextItalic },
						width,
					).height;
					nextElement.width = width;
					nextElement.height = Math.max(
						MIN_TEXT_BOX_HEIGHT,
						nextContentHeight,
						element.height + (nextContentHeight - previousContentHeight),
					);
				} else {
					const bounds = measureTextLayout(element.text ?? "", nextFontSize, { bold: nextBold, italic: nextItalic });
					nextElement.width = bounds.width;
					nextElement.height = bounds.height;
				}
			}
			return nextElement;
		});
		if (!changed) return;
		this.commitElements(nextElements);
	}

	undo(): void {
		if (!this.canEdit) return;
		const previous = this.history.undo();
		if (!previous) return;
		this.state = { ...this.state, elements: previous };
		this.syncNodes();
		this.pruneSelection();
		this.emitHistoryStatus();
		this.callbacks.onStateChange?.(this.state);
	}

	redo(): void {
		if (!this.canEdit) return;
		const next = this.history.redo();
		if (!next) return;
		this.state = { ...this.state, elements: next };
		this.syncNodes();
		this.pruneSelection();
		this.emitHistoryStatus();
		this.callbacks.onStateChange?.(this.state);
	}

	deleteSelected(): void {
		this.deleteElements([...this.selectedIds]);
	}

	deleteElements(ids: readonly string[]): void {
		if (!this.canEdit || ids.length === 0) return;
		const requested = new Set(ids);
		const removable = new Set([...requested].filter((id) => {
			const element = this.elementMap.get(id);
			return Boolean(element && !element.locked);
		}));
		if (removable.size === 0) return;
		const remaining = this.state.elements.filter((element) => !removable.has(element.id));
		for (const id of removable) this.selectedIds.delete(id);
		this.commitElements(remaining);
		this.syncTransformer();
		this.callbacks.onSelectionChange?.([...this.selectedIds]);
	}

	duplicateSelected(): void {
		if (!this.canEdit || this.selectedIds.size === 0) return;
		const remainingSlots = Math.max(0, CANVAS_MAX_ELEMENTS - this.state.elements.length);
		if (remainingSlots === 0) return;
		const duplicates: CanvasElement[] = [];
		const newIds: string[] = [];
		for (const element of this.state.elements) {
			if (duplicates.length >= remainingSlots) break;
			if (!this.selectedIds.has(element.id) || element.locked) continue;
			const id = createElementId();
			duplicates.push({
				...element,
				id,
				x: element.x + 20,
				y: element.y + 20,
				seed: createSeed(),
				...(element.points ? { points: element.points.map(([px, py]) => [px, py] as CanvasPoint) } : {}),
				...(element.pressures ? { pressures: [...element.pressures] } : {}),
			});
			newIds.push(id);
		}
		if (duplicates.length === 0) return;
		this.selectedIds = new Set(newIds);
		this.commitElements([...this.state.elements, ...duplicates]);
		this.syncTransformer();
		this.callbacks.onSelectionChange?.(newIds);
	}

	clearBoard(): void {
		if (!this.canEdit || this.state.elements.length === 0) return;
		this.selectedIds.clear();
		this.commitElements([]);
		this.syncTransformer();
		this.callbacks.onSelectionChange?.([]);
	}

	selectElement(id: string, additive = false): void {
		const element = this.elementMap.get(id);
		if (!this.canEdit || !element || element.locked) return;
		if (additive) {
			if (this.selectedIds.has(id)) this.selectedIds.delete(id);
			else this.selectedIds.add(id);
		} else {
			this.selectedIds = new Set([id]);
		}
		this.syncTransformer();
		this.callbacks.onSelectionChange?.([...this.selectedIds]);
	}

	getSelectedIds(): string[] {
		return [...this.selectedIds];
	}

	setSelectedLocked(locked: boolean): void {
		this.setElementsLocked([...this.selectedIds], locked);
	}

	setElementsLocked(ids: readonly string[], locked: boolean): void {
		if (!this.canEdit || ids.length === 0) return;
		const targets = new Set(ids);
		let changed = false;
		const nextElements = this.state.elements.map((element) => {
			if (!targets.has(element.id)) return element;
			if (locked) {
				if (element.locked) return element;
				changed = true;
				return { ...element, locked: true };
			}
			if (!element.locked) return element;
			changed = true;
			const unlocked = { ...element };
			delete unlocked.locked;
			return unlocked;
		});
		if (!changed) return;
		let selectionChanged = false;
		if (locked) {
			for (const id of targets) {
				if (this.selectedIds.delete(id)) selectionChanged = true;
			}
		}
		this.commitElements(nextElements);
		this.syncTransformer();
		if (selectionChanged) this.callbacks.onSelectionChange?.([...this.selectedIds]);
	}

	moveSelectedLayer(direction: 1 | -1): void {
		if (!this.canEdit || this.selectedIds.size === 0) return;
		const next = [...this.state.elements];
		const selected = this.selectedIds;
		let changed = false;
		if (direction > 0) {
			for (let index = next.length - 2; index >= 0; index -= 1) {
				const element = next[index];
				const following = next[index + 1];
				if (selected.has(element.id) && !element.locked && !selected.has(following.id)) {
					next[index] = following;
					next[index + 1] = element;
					changed = true;
				}
			}
		} else {
			for (let index = 1; index < next.length; index += 1) {
				const element = next[index];
				const previous = next[index - 1];
				if (selected.has(element.id) && !element.locked && !selected.has(previous.id)) {
					next[index] = previous;
					next[index - 1] = element;
					changed = true;
				}
			}
		}
		if (changed) this.commitElements(next);
	}

	hitElementAtClientPoint(clientX: number, clientY: number): string | null {
		const bounds = this.container.getBoundingClientRect();
		const hit = this.stage.getIntersection({
			x: clientX - bounds.left,
			y: clientY - bounds.top,
		});
		return this.elementIdFromNode(hit);
	}

	previewElementTransform(
		id: string,
		target: { x: number; y: number; width: number; height: number; rotation: number },
	): void {
		if (!this.canEdit) return;
		if (this.previewMediaId !== id || !this.previewBaseElements) {
			const base = this.state.elements;
			const mediaIndex = base.findIndex((element) => element.id === id);
			const media = mediaIndex >= 0 ? base[mediaIndex] : undefined;
			if (!media) return;
			this.previewMediaId = id;
			this.previewBaseElements = base.map((element) => ({ ...element }));
			this.previewAttachedIds = new Set<string>();
			const minX = media.x;
			const maxX = media.x + media.width;
			const minY = media.y;
			const maxY = media.y + media.height;
			for (let index = mediaIndex + 1; index < base.length; index += 1) {
				const element = base[index];
				if (element.type === "image" || element.type === "audio" || element.type === "video") continue;
				const centerX = element.x + element.width / 2;
				const centerY = element.y + element.height / 2;
				if (centerX >= minX && centerX <= maxX && centerY >= minY && centerY <= maxY) {
					this.previewAttachedIds.add(element.id);
				}
			}
		}
		const base = this.previewBaseElements;
		const media = base.find((element) => element.id === id);
		if (!base || !media) return;
		const scaleX = media.width !== 0 ? target.width / media.width : 1;
		const scaleY = media.height !== 0 ? target.height / media.height : 1;
		const proportionalScale = Math.min(Math.abs(scaleX), Math.abs(scaleY));
		const mediaRotation = media.rotation ?? 0;
		const rotationDelta = target.rotation - mediaRotation;
		const rad = rotationDelta * Math.PI / 180;
		const cos = Math.cos(rad), sin = Math.sin(rad);
		const baseCenterX = media.x + media.width / 2;
		const baseCenterY = media.y + media.height / 2;
		const targetCenterX = target.x + target.width / 2;
		const targetCenterY = target.y + target.height / 2;
		const round = (value: number) => Math.round(value * 10) / 10;
		const nextElements = base.map((element) => {
			if (element.id === id) {
				return { ...element, x: target.x, y: target.y, width: target.width, height: target.height, rotation: target.rotation };
			}
			if (!this.previewAttachedIds.has(element.id)) return element;
			const relativeX = (element.x - baseCenterX) * scaleX;
			const relativeY = (element.y - baseCenterY) * scaleY;
			const next: CanvasElement = {
				...element,
				x: round(targetCenterX + relativeX * cos - relativeY * sin),
				y: round(targetCenterY + relativeX * sin + relativeY * cos),
				width: round(element.width * scaleX),
				height: round(element.height * scaleY),
				rotation: round((element.rotation ?? 0) + rotationDelta),
				strokeWidth: clamp(round(element.strokeWidth * proportionalScale), 1, 32),
			};
			if (element.points) {
				next.points = element.points.map(([px, py]) => [round(px * scaleX), round(py * scaleY)]);
			}
			if (element.type === "text" && element.fontSize !== undefined) {
				next.fontSize = clamp(Math.round(element.fontSize * proportionalScale), 8, 128);
			}
			return next;
		});
		this.state = { ...this.state, elements: nextElements };
		this.syncNodes();
	}

	clearTransformPreview(): void {
		this.previewMediaId = null;
		this.previewBaseElements = null;
		this.previewAttachedIds.clear();
	}

	updateElements(patches: ReadonlyMap<string, Partial<CanvasElement>>, recordHistory = true): void {
		if (!this.canEdit || patches.size === 0) return;
		let changed = false;
		const nextElements = this.state.elements.map((element) => {
			const patch = patches.get(element.id);
			if (!patch || element.locked) return element;
			changed = true;
			return { ...element, ...patch };
		});
		if (!changed) return;
		if (recordHistory) {
			this.commitElements(nextElements);
			return;
		}
		this.state = { ...this.state, elements: nextElements };
		this.history.syncExternal(nextElements);
		this.syncNodes();
		this.emitHistoryStatus();
		this.callbacks.onStateChange?.(this.state);
	}

	addElements(elements: CanvasElement[]): void {
		if (!this.canEdit) return;
		const remaining = Math.max(0, CANVAS_MAX_ELEMENTS - this.state.elements.length);
		if (remaining === 0 || elements.length === 0) return;
		this.commitElements([...this.state.elements, ...elements.slice(0, remaining)]);
	}

	removeElement(id: string): void {
		if (!this.canEdit || !this.elementMap.has(id)) return;
		this.selectedIds.delete(id);
		this.commitElements(this.state.elements.filter((element) => element.id !== id));
		this.syncTransformer();
		this.callbacks.onSelectionChange?.([...this.selectedIds]);
	}

	resetCamera(): void {
		this.cancelZoomAnimation();
		this.zoomTarget = 1;
		this.applyCameraState({ x: 0, y: 0, zoom: 1 });
	}

	zoomByStep(direction: 1 | -1, screenX?: number, screenY?: number): void {
		const nextTarget = snapZoom(this.zoomTarget + direction * ZOOM_STEP);
		if (nextTarget === this.zoomTarget) return;
		this.zoomTarget = nextTarget;
		this.animateZoomTo(
			nextTarget,
			screenX ?? this.stage.width() / 2,
			screenY ?? this.stage.height() / 2,
		);
	}

	commitTextEdit(
		elementId: string | null,
		worldX: number,
		worldY: number,
		rawText: string,
		fontSize: number,
		color: string,
		recordHistory = true,
		textStyle?: {
			bold?: boolean;
			italic?: boolean;
			underline?: boolean;
			strike?: boolean;
			textBox?: boolean;
			width?: number;
			height?: number;
		},
	): string | null {
		if (!this.canEdit) return elementId;
		const text = rawText;
		if (elementId) {
			const existing = this.elementMap.get(elementId);
			if (existing?.type === "text") {
				if (!text.trim()) {
					this.selectedIds.delete(elementId);
					this.syncTransformer();
					this.callbacks.onSelectionChange?.([...this.selectedIds]);
					this.applyElements(
						this.state.elements.filter((element) => element.id !== elementId),
						recordHistory,
					);
					return null;
				}
				if (
					existing.text === text &&
					existing.fontSize === fontSize &&
					existing.stroke === color
				) {
					return elementId;
				}
				let bounds: { width: number; height: number };
				if (existing.textBox) {
					const width = Math.max(MIN_TEXT_BOX_WIDTH, existing.width);
					const previousContentHeight = measureTextLayout(
						existing.text ?? "",
						existing.fontSize ?? fontSize,
						existing,
						width,
					).height;
					const nextContentHeight = measureTextLayout(text, fontSize, existing, width).height;
					bounds = {
						width,
						height: Math.max(
							MIN_TEXT_BOX_HEIGHT,
							nextContentHeight,
							existing.height + (nextContentHeight - previousContentHeight),
						),
					};
				} else {
					bounds = measureTextLayout(text, fontSize, existing);
				}
				const nextElements = this.state.elements.map((element) =>
					element.id === elementId
						? {
								...element,
								text,
								fontSize,
								stroke: color,
								...bounds,
							}
						: element,
				);
				this.applyElements(nextElements, recordHistory);
				return elementId;
			}
		}

		if (!text.trim()) return null;
		if (this.state.elements.length >= CANVAS_MAX_ELEMENTS) return null;
		const bold = textStyle?.bold ?? this.style.bold;
		const italic = textStyle?.italic ?? this.style.italic;
		const underline = textStyle?.underline ?? this.style.underline;
		const strike = textStyle?.strike ?? this.style.strike;
		const boxed = textStyle?.textBox === true;
		const width = boxed ? Math.max(MIN_TEXT_BOX_WIDTH, textStyle?.width ?? MIN_TEXT_BOX_WIDTH) : undefined;
		const bounds = width !== undefined
			? {
					width,
					height: Math.max(
						MIN_TEXT_BOX_HEIGHT,
						textStyle?.height ?? MIN_TEXT_BOX_HEIGHT,
						measureTextLayout(text, fontSize, { bold, italic }, width).height,
					),
				}
			: measureTextLayout(text, fontSize, { bold, italic });
		const newElement: CanvasElement = {
			id: createElementId(),
			type: "text",
			x: worldX,
			y: worldY,
			...bounds,
			rotation: 0,
			stroke: color,
			fill: "transparent",
			strokeWidth: this.style.strokeWidth,
			strokeStyle: "solid",
			fillStyle: "hachure",
			roughness: 0,
			opacity: this.style.opacity,
			seed: createSeed(),
			text,
			fontSize,
			...(bold ? { bold: true } : {}),
			...(italic ? { italic: true } : {}),
			...(underline ? { underline: true } : {}),
			...(strike ? { strike: true } : {}),
			...(boxed ? { textBox: true } : {}),
		};
		this.applyElements([...this.state.elements, newElement], recordHistory);
		return newElement.id;
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		this.cancelZoomAnimation();
		if (this.marqueeStart) {
			this.marqueeStart = null;
			this.callbacks.onMarqueeChange?.(false);
		}
		this.resizeObserver.disconnect();
		window.removeEventListener("keydown", this.onKeyDown);
		window.removeEventListener("keyup", this.onKeyUp);
		window.removeEventListener("blur", this.onWindowBlur);
		window.removeEventListener("pointerdown", this.onRightPanPointerDown, true);
		window.removeEventListener("pointermove", this.onRightPanPointerMove, true);
		window.removeEventListener("pointerup", this.onRightPanPointerUp, true);
		window.removeEventListener("pointercancel", this.onRightPanPointerUp, true);
		window.removeEventListener("mousedown", this.onRightPanMouseDown, true);
		window.removeEventListener("mousemove", this.onRightPanMouseMove, true);
		window.removeEventListener("mouseup", this.onRightPanMouseUp, true);
		window.removeEventListener("contextmenu", this.onContextMenuCapture, true);
		window.clearTimeout(this.suppressContextMenuTimer);
		const eventRoot = this.eventRoot;
		if (eventRoot) {
			eventRoot.removeEventListener("mousedown", this.onForwardMouse);
			eventRoot.removeEventListener("mousemove", this.onForwardMouse);
			eventRoot.removeEventListener("mouseup", this.onForwardMouse);
			eventRoot.removeEventListener("mouseleave", this.onForwardMouseLeave);
			eventRoot.removeEventListener("wheel", this.onForwardWheel);
			eventRoot.removeEventListener("touchstart", this.onForwardTouch);
			eventRoot.removeEventListener("touchmove", this.onForwardTouch);
			eventRoot.removeEventListener("touchend", this.onForwardTouch);
			eventRoot.removeEventListener("touchcancel", this.onForwardTouch);
		}
		this.eventRoot = null;
		this.forwardingMouse = false;
		this.stage.destroy();
		this.nodeMap.clear();
		this.elementMap.clear();
	}

	private handleResize(): void {
		if (this.destroyed) return;
		const width = Math.max(1, this.container.clientWidth);
		const height = Math.max(1, this.container.clientHeight);
		this.stage.size({ width, height });
		this.gridLayer.batchDraw();
	}

	private applyBackgroundStyle(): void {
		this.container.style.backgroundColor = "transparent";
		const surface = this.container.parentElement ?? this.container;
		surface.style.backgroundColor = this.state.background || "#18181a";
	}

	private applyCamera(): void {
		this.sceneLayer.position({ x: this.camera.x, y: this.camera.y });
		this.sceneLayer.scale({ x: this.camera.zoom, y: this.camera.zoom });
		this.overlayLayer.position({ x: this.camera.x, y: this.camera.y });
		this.overlayLayer.scale({ x: this.camera.zoom, y: this.camera.zoom });
		this.gridLayer.batchDraw();
		this.sceneLayer.batchDraw();
		this.overlayLayer.batchDraw();
	}

	private applyCameraState(camera: CanvasCamera): void {
		this.camera = camera;
		this.applyCamera();
		this.callbacks.onCameraChange?.({ ...this.camera });
	}

	private cancelZoomAnimation(): void {
		if (this.zoomFrame !== null) {
			cancelAnimationFrame(this.zoomFrame);
			this.zoomFrame = null;
		}
		this.zoomDestination = null;
	}

	private completeZoomAnimation(): void {
		if (this.zoomFrame === null) return;
		const destination = this.zoomDestination;
		this.cancelZoomAnimation();
		if (destination) {
			this.zoomTarget = destination.zoom;
			this.applyCameraState({ ...destination });
		}
	}

	private animateZoomTo(targetZoom: number, screenX: number, screenY: number): void {
		const from = { ...this.camera };
		const nextZoom = snapZoom(targetZoom);
		const worldPointX = (screenX - from.x) / from.zoom;
		const worldPointY = (screenY - from.y) / from.zoom;
		const destination: CanvasCamera = {
			zoom: nextZoom,
			x: screenX - worldPointX * nextZoom,
			y: screenY - worldPointY * nextZoom,
		};
		this.cancelZoomAnimation();
		const reduceMotion = typeof window !== "undefined"
			&& window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
		if (reduceMotion || Math.abs(destination.zoom - from.zoom) < 0.0001) {
			this.zoomTarget = destination.zoom;
			this.applyCameraState(destination);
			return;
		}
		this.zoomDestination = destination;
		const startedAt = performance.now();
		const tick = (now: number) => {
			if (this.destroyed) {
				this.zoomFrame = null;
				this.zoomDestination = null;
				return;
			}
			const progress = Math.min(1, Math.max(0, (now - startedAt) / ZOOM_ANIMATION_MS));
			const eased = 1 - Math.pow(1 - progress, 3);
			this.applyCameraState({
				x: from.x + (destination.x - from.x) * eased,
				y: from.y + (destination.y - from.y) * eased,
				zoom: from.zoom + (destination.zoom - from.zoom) * eased,
			});
			if (progress < 1) {
				this.zoomFrame = requestAnimationFrame(tick);
			} else {
				this.zoomFrame = null;
				this.zoomDestination = null;
				this.zoomTarget = destination.zoom;
			}
		};
		this.zoomFrame = requestAnimationFrame(tick);
	}

	private pointerToWorld(screenX: number, screenY: number): CanvasPoint {
		return [(screenX - this.camera.x) / this.camera.zoom, (screenY - this.camera.y) / this.camera.zoom];
	}

	private worldToScreen(worldX: number, worldY: number): CanvasPoint {
		return [worldX * this.camera.zoom + this.camera.x, worldY * this.camera.zoom + this.camera.y];
	}

	private commitElements(elements: CanvasElement[]): void {
		this.applyElements(elements, true);
	}

	private applyElements(elements: CanvasElement[], recordHistory: boolean): void {
		this.state = { ...this.state, elements };
		if (recordHistory) this.history.push(elements);
		else this.history.syncExternal(elements);
		this.syncNodes();
		this.syncTransformer();
		this.emitHistoryStatus();
		this.callbacks.onStateChange?.(this.state);
	}

	private emitHistoryStatus(): void {
		this.callbacks.onHistoryChange?.({
			canUndo: this.history.canUndo(),
			canRedo: this.history.canRedo(),
		});
	}

	clearSelection(): void {
		if (this.selectedIds.size === 0) return;
		this.selectedIds.clear();
		this.syncTransformer();
		this.callbacks.onSelectionChange?.([]);
	}

	setEditingTextId(id: string | null): void {
		if (this.editingTextId === id) return;
		this.editingTextId = id;
		this.syncTransformer();
	}

	private pruneSelection(): void {
		let changed = false;
		for (const id of [...this.selectedIds]) {
			const element = this.elementMap.get(id);
			if (!element || element.locked) {
				this.selectedIds.delete(id);
				changed = true;
			}
		}
		this.syncTransformer();
		if (changed) this.callbacks.onSelectionChange?.([...this.selectedIds]);
	}

	private hasSelectedTextNode(): boolean {
		return this.transformer?.nodes().some((node) => this.elementMap.get(node.id())?.type === "text") ?? false;
	}

	private syncTransformer(): void {
		const editing = this.editingTextId !== null && this.selectedIds.has(this.editingTextId);
		const toolAllowsSelection = this.tool === "select" || this.tool === "text";
		if ((!toolAllowsSelection && !editing) || this.selectedIds.size === 0) {
			this.transformer.nodes([]);
			this.overlayLayer.batchDraw();
			return;
		}
		const nodes: Konva.Node[] = [];
		for (const id of this.selectedIds) {
			const element = this.elementMap.get(id);
			if (element?.locked) continue;
			if (this.tool === "text" && element?.type !== "text" && id !== this.editingTextId) continue;
			if (!toolAllowsSelection && id !== this.editingTextId) continue;
			const node = this.nodeMap.get(id);
			if (node) nodes.push(node);
		}
		this.transformer.nodes(nodes);
		this.transformer.forceUpdate();
		this.overlayLayer.batchDraw();
	}

	private syncDraggability(): void {
		for (const node of this.nodeMap.values()) {
			const element = this.elementMap.get(node.id());
			const draggable = this.canEdit && !element?.locked
				&& (this.tool === "select" || (this.tool === "text" && element?.type === "text"));
			node.draggable(draggable);
		}
	}

	private syncNodes(): void {
		const finishBatch = Konva.beginUpdateBatch();
		try {
			const nextIds = new Set(this.state.elements.map((element) => element.id));
			this.elementMap.clear();

			for (const [id, node] of this.nodeMap.entries()) {
				if (!nextIds.has(id)) {
					node.destroy();
					this.nodeMap.delete(id);
				}
			}

			for (let index = 0; index < this.state.elements.length; index += 1) {
				const element = this.state.elements[index];
				this.elementMap.set(element.id, element);
				const elementDraggable = this.canEdit && !element.locked
					&& (this.tool === "select" || (this.tool === "text" && element.type === "text"));
				if (element.type === "image" || element.type === "audio" || element.type === "video") {
					const mediaNode = this.nodeMap.get(element.id);
					if (mediaNode) {
						mediaNode.destroy();
						this.nodeMap.delete(element.id);
					}
					continue;
				}
				const existing = this.nodeMap.get(element.id);
				const erasedFade = this.pendingEraseIds.has(element.id) ? 0.35 : 1;

				if (element.type === "text") {
					const configureText = (group: Group) => {
						const background = group.findOne<Rect>(".text-background");
						const textNode = group.findOne<KonvaText>(".text-glyph");
						if (!background || !textNode) return;
						group.setAttrs({
							x: element.x,
							y: element.y,
							rotation: element.rotation,
							opacity: (element.opacity / 100) * erasedFade,
							scaleX: 1,
							scaleY: 1,
							draggable: elementDraggable,
						});
						const boxed = element.textBox === true;
						const boxWidth = boxed ? Math.max(MIN_TEXT_BOX_WIDTH, element.width) : undefined;
						textNode.setAttrs({
							x: 0,
							y: 0,
							text: element.text ?? "",
							fontSize: element.fontSize ?? 22,
							fill: element.stroke,
							fontStyle: textFontStyle(element),
							textDecoration: textDecoration(element),
							width: boxWidth,
							height: undefined,
							wrap: "word",
							padding: TEXT_PADDING,
							scaleX: 1,
							scaleY: 1,
						});
						let boxHeight: number;
						if (boxed) {
							const contentHeight = Math.max(MIN_TEXT_BOX_HEIGHT, roundTenth(textNode.getHeight()));
							boxHeight = Math.max(MIN_TEXT_BOX_HEIGHT, element.height, contentHeight);
							textNode.height(boxHeight);
						} else {
							boxHeight = Math.max(1, textNode.getHeight());
						}
						const hasBackground = element.fill !== "transparent";
						background.setAttrs({
							x: 0,
							y: 0,
							width: boxed ? boxWidth : Math.max(1, textNode.getWidth()),
							height: boxHeight,
							fill: hasBackground ? element.fill : undefined,
							visible: true,
							listening: hasBackground,
						});
						group.zIndex(index);
					};
					if (existing instanceof Group) {
						configureText(existing);
					} else {
						existing?.destroy();
						const group = new Group({
							id: element.id,
						});
						const background = new Rect({
							name: "text-background",
							x: 0,
							y: 0,
							width: 0,
							height: 0,
							listening: false,
						});
						const textNode = new KonvaText({
							name: "text-glyph",
							x: 0,
							y: 0,
							text: element.text ?? "",
							fontSize: element.fontSize ?? 22,
							fontFamily: TEXT_FONT_FAMILY,
							fill: element.stroke,
							padding: TEXT_PADDING,
							scaleX: 1,
							scaleY: 1,
						});
						group.add(background, textNode);
						configureText(group);
						this.attachNodeEvents(group, element.id);
						this.sceneLayer.add(group);
						group.zIndex(index);
						this.nodeMap.set(element.id, group);
					}
					continue;
				}

				const hitStrokeWidth = Math.max(18, element.strokeWidth + 14);
				const shapeFill = element.fill !== "transparent" ? element.fill : undefined;

				if (existing && !(existing instanceof KonvaText) && !(existing instanceof Group)) {
					existing.setAttrs({
						x: element.x,
						y: element.y,
						width: Math.max(1, Math.abs(element.width)),
						height: Math.max(1, Math.abs(element.height)),
						rotation: element.rotation,
						opacity: (element.opacity / 100) * erasedFade,
						stroke: element.stroke,
						fill: shapeFill,
						hitStrokeWidth,
						strokeScaleEnabled: false,
						lineCap: "round",
						lineJoin: "round",
						scaleX: 1,
						scaleY: 1,
						draggable: elementDraggable,
					});
					existing.zIndex(index);
				} else {
					existing?.destroy();
					const shape = new Konva.Shape({
						id: element.id,
						x: element.x,
						y: element.y,
						width: Math.max(1, Math.abs(element.width)),
						height: Math.max(1, Math.abs(element.height)),
						rotation: element.rotation,
						opacity: (element.opacity / 100) * erasedFade,
						stroke: element.stroke,
						fill: shapeFill,
						hitStrokeWidth,
						strokeScaleEnabled: false,
						lineCap: "round",
						lineJoin: "round",
						draggable: elementDraggable,
						sceneFunc: (ctx) => {
							const current = this.elementMap.get(element.id);
							if (!current) return;
							renderCanvasElementScene(ctx, current);
						},
						hitFunc: (ctx, node) => {
							const current = this.elementMap.get(element.id);
							if (!current) return;
							renderCanvasElementHit(ctx, node, current);
						},
					});
					this.attachNodeEvents(shape, element.id);
					this.sceneLayer.add(shape);
					shape.zIndex(index);
					this.nodeMap.set(element.id, shape);
				}
			}
		} finally {
			finishBatch();
		}
		this.sceneLayer.batchDraw();
	}

	private elementIdFromNode(node: Konva.Node | null | undefined): string | null {
		let current: Konva.Node | null = node ?? null;
		while (current) {
			const id = current.id();
			if (id && this.elementMap.has(id)) return id;
			current = current.getParent();
		}
		return null;
	}

	private attachNodeEvents(node: Konva.Node, id: string): void {
		node.on("mousedown touchstart", (event) => {
			if (!this.canEdit || this.isPanning || this.spacePressed) return;
			const mouseButton = "button" in event.evt ? event.evt.button : 0;
			if (mouseButton !== 0) return;
			const currentElement = this.elementMap.get(id);
			if (currentElement?.locked) return;
			if (this.tool === "eraser") {
				event.cancelBubble = true;
				this.isErasing = true;
				const pos = this.stage.getPointerPosition();
				this.eraseLastPointer = pos ? [pos.x, pos.y] : null;
				this.markEraseTarget(id);
				return;
			}
			const textToolText = this.tool === "text" && currentElement?.type === "text";
			if (this.tool !== "select" && !textToolText) return;
			event.cancelBubble = true;
			const shift = Boolean((event.evt as { shiftKey?: boolean }).shiftKey);
			if (shift) {
				if (this.selectedIds.has(id)) this.selectedIds.delete(id);
				else this.selectedIds.add(id);
			} else if (!this.selectedIds.has(id)) {
				this.selectedIds = new Set([id]);
			}
			this.syncTransformer();
			this.callbacks.onSelectionChange?.([...this.selectedIds]);
			if (currentElement?.type === "text" && !shift) this.registerTextClick(id);
		});

		node.on("dblclick dbltap", () => {
			if (!this.canEdit) return;
			const element = this.elementMap.get(id);
			if (element?.type !== "text" || element.locked) return;
			this.requestTextEdit(element);
		});

		node.on("dragstart", () => {
			this.pendingTextClick = null;
			this.lastTextClick = null;
		});

		node.on("dragend", () => {
			this.pendingTextClick = null;
			this.lastTextClick = null;
			if (!this.canEdit) return;
			const nextElements = this.state.elements.map((element) => {
				const movedNode = this.nodeMap.get(element.id);
				if (!movedNode || (element.id !== id && !this.selectedIds.has(element.id))) return element;
				return {
					...element,
					x: Math.round(movedNode.x() * 10) / 10,
					y: Math.round(movedNode.y() * 10) / 10,
				};
			});
			this.commitElements(nextElements);
		});
	}

	private registerTextClick(id: string): void {
		const pointer = this.stage.getPointerPosition();
		const element = this.elementMap.get(id);
		if (!pointer || element?.type !== "text" || element.locked) return;
		this.pendingTextClick = { id, startX: pointer.x, startY: pointer.y, time: performance.now() };
	}

	private isTransformerTarget(target: unknown): boolean {
		let node = target as Konva.Node | null;
		while (node) {
			if (node === this.transformer) return true;
			node = typeof node.getParent === "function" ? node.getParent() : null;
		}
		return false;
	}

	private registerTransformerTextClick(target: unknown): void {
		const node = target as Konva.Node | null;
		if (!node || typeof node.name !== "function" || node.name() !== "back") return;
		if (this.transformer.getActiveAnchor() !== null || this.selectedIds.size !== 1) return;
		const [id] = [...this.selectedIds];
		if (id) this.registerTextClick(id);
	}

	private finishPendingTextClick(): void {
		const pending = this.pendingTextClick;
		this.pendingTextClick = null;
		if (!pending || (this.tool !== "select" && this.tool !== "text")) return;
		const pointer = this.stage.getPointerPosition();
		if (!pointer) return;
		if (Math.hypot(pointer.x - pending.startX, pointer.y - pending.startY) >= 6) return;
		const now = performance.now();
		const isDoubleClick = this.lastTextClick?.id === pending.id && now - this.lastTextClick.time <= 450;
		if (!isDoubleClick) {
			this.lastTextClick = { id: pending.id, time: now };
			return;
		}
		this.lastTextClick = null;
		const element = this.elementMap.get(pending.id);
		if (element?.type === "text" && !element.locked) this.requestTextEdit(element);
	}

	private requestTextEdit(element: CanvasElement): void {
		if (element.type !== "text" || element.locked) return;
		const [screenX, screenY] = this.worldToScreen(element.x, element.y);
		const boxed = element.textBox === true;
		const width = boxed ? Math.max(MIN_TEXT_BOX_WIDTH, element.width) : element.width;
		const height = boxed
			? Math.max(
					MIN_TEXT_BOX_HEIGHT,
					element.height,
					measureTextLayout(element.text ?? "", element.fontSize ?? 22, element, width).height,
				)
			: element.height;
		this.callbacks.onTextEditRequest?.({
			elementId: element.id,
			worldX: element.x,
			worldY: element.y,
			screenX,
			screenY,
			initialText: element.text ?? "",
			fontSize: element.fontSize ?? 22,
			color: element.stroke,
			bold: element.bold === true,
			italic: element.italic === true,
			underline: element.underline === true,
			strike: element.strike === true,
			zoom: this.camera.zoom,
			textBox: boxed,
			width,
			height,
			rotation: element.rotation ?? 0,
		});
	}

	private layoutTextBox(node: Group, width: number, height: number): { width: number; height: number } | null {
		const textNode = node.findOne<KonvaText>(".text-glyph");
		const background = node.findOne<Rect>(".text-background");
		if (!textNode || !background) return null;
		const previousWidth = Math.max(MIN_TEXT_BOX_WIDTH, background.width());
		const previousHeight = Math.max(MIN_TEXT_BOX_HEIGHT, background.height());
		const nextWidth = Math.max(MIN_TEXT_BOX_WIDTH, roundTenth(width));
		const requestedHeight = Math.max(MIN_TEXT_BOX_HEIGHT, roundTenth(height));
		textNode.setAttrs({ width: previousWidth, height: undefined, wrap: "word" });
		const previousContentHeight = Math.max(MIN_TEXT_BOX_HEIGHT, roundTenth(textNode.getHeight()));
		textNode.setAttrs({ width: nextWidth, height: undefined, wrap: "word" });
		const contentHeight = Math.max(MIN_TEXT_BOX_HEIGHT, roundTenth(textNode.getHeight()));
		const widthChanged = Math.abs(nextWidth - previousWidth) > 0.05;
		const heightScaled = Math.abs(requestedHeight - previousHeight) > 0.05;
		const flowHeight = widthChanged && !heightScaled
			? requestedHeight + (contentHeight - previousContentHeight)
			: requestedHeight;
		const nextHeight = Math.max(MIN_TEXT_BOX_HEIGHT, contentHeight, flowHeight);
		textNode.height(nextHeight);
		background.setAttrs({ width: nextWidth, height: nextHeight });
		return { width: nextWidth, height: nextHeight };
	}

	private bindStageEvents(): void {
		this.transformer.on("transform", () => {
			if (!this.canEdit) return;
			for (const node of this.transformer.nodes()) {
				if (!(node instanceof Group)) continue;
				const element = this.elementMap.get(node.id());
				if (element?.type !== "text") continue;
				const rawScaleX = node.scaleX();
				const rawScaleY = node.scaleY();
				if (rawScaleX <= 0 || rawScaleY <= 0) continue;
				const scaleX = rawScaleX;
				const scaleY = rawScaleY;
				if (scaleX <= 0.0001 || scaleY <= 0.0001) continue;
				if (Math.abs(scaleX - 1) < 0.0001 && Math.abs(scaleY - 1) < 0.0001) continue;
				const background = node.findOne<Rect>(".text-background");
				if (!background) continue;
				this.layoutTextBox(node, background.width() * scaleX, background.height() * scaleY);
				node.scaleX(1);
				node.scaleY(1);
			}
		});

		this.transformer.on("transformend", () => {
			if (!this.canEdit) return;
			const attachedIds = new Set(this.transformer.nodes().map((node) => node.id()));
			if (attachedIds.size === 0) return;

			const nextElements = this.state.elements.map((element) => {
				if (!attachedIds.has(element.id)) return element;
				const node = this.nodeMap.get(element.id);
				if (!node) return element;

				const scaleX = node.scaleX();
				const scaleY = node.scaleY();
				node.scaleX(1);
				node.scaleY(1);

				if (element.type === "text") {
					let nextWidth = Math.max(MIN_TEXT_BOX_WIDTH, element.width);
					let nextHeight = Math.max(MIN_TEXT_BOX_HEIGHT, element.height);
					if (node instanceof Group) {
						const background = node.findOne<Rect>(".text-background");
						if (background) {
							const layout = this.layoutTextBox(
								node,
								background.width() * Math.abs(scaleX),
								background.height() * Math.abs(scaleY),
							);
							if (layout) {
								nextWidth = layout.width;
								nextHeight = layout.height;
							}
						}
					}
					return {
						...element,
						x: Math.round(node.x() * 10) / 10,
						y: Math.round(node.y() * 10) / 10,
						rotation: Math.round(node.rotation() * 10) / 10,
						width: nextWidth,
						height: nextHeight,
						textBox: true,
					};
				}

				if ((element.type === "freedraw" || element.type === "line" || element.type === "arrow") && element.points) {
					const scaledPoints: CanvasPoint[] = element.points.map(([px, py]) => [
						Math.round(px * scaleX * 10) / 10,
						Math.round(py * scaleY * 10) / 10,
					]);
					const bounds = computeCanvasPointsBounds(scaledPoints);
					return {
						...element,
						x: Math.round(node.x() * 10) / 10,
						y: Math.round(node.y() * 10) / 10,
						width: Math.round(bounds.width * 10) / 10,
						height: Math.round(bounds.height * 10) / 10,
						rotation: Math.round(node.rotation() * 10) / 10,
						points: scaledPoints,
					};
				}

				return {
					...element,
					x: Math.round(node.x() * 10) / 10,
					y: Math.round(node.y() * 10) / 10,
					width: Math.max(8, Math.round(element.width * Math.abs(scaleX) * 10) / 10),
					height: Math.max(8, Math.round(element.height * Math.abs(scaleY) * 10) / 10),
					rotation: Math.round(node.rotation() * 10) / 10,
				};
			});

			this.commitElements(nextElements);
			this.syncTransformer();
		});

		this.stage.on("wheel", (event) => {
			event.evt.preventDefault();
			const pointer = this.stage.getPointerPosition();
			if (!pointer || event.evt.deltaY === 0) return;
			const direction = event.evt.deltaY > 0 ? -1 : 1;
			this.zoomByStep(direction, pointer.x, pointer.y);
		});

		this.stage.on("mousedown touchstart", (event) => {
			const pointer = this.stage.getPointerPosition();
			if (!pointer) return;

			const mouseButton = "button" in event.evt ? event.evt.button : 0;
			if (mouseButton === 2) return;
			this.completeZoomAnimation();
			if (mouseButton === 1 || this.spacePressed || !this.canEdit) {
				this.isPanning = true;
				this.panLastPointer = [pointer.x, pointer.y];
				this.updateCursor();
				return;
			}

			if (mouseButton !== 0) return;
			const [worldX, worldY] = this.pointerToWorld(pointer.x, pointer.y);

			if (this.tool === "eraser") {
				this.isErasing = true;
				this.eraseLastPointer = [pointer.x, pointer.y];
				this.sweepEraserAt(pointer.x, pointer.y);
				return;
			}

			if (this.tool === "text") {
				if (this.isTransformerTarget(event.target)) {
					this.textPointerDown = null;
					this.registerTransformerTextClick(event.target);
					return;
				}
				if (!event.evt.shiftKey) this.clearSelection();
				if (event.target === this.stage) event.evt.preventDefault();
				this.pendingTextClick = null;
				this.lastTextClick = null;
				this.textPointerDown = [pointer.x, pointer.y];
				return;
			}

			if (this.tool === "select") {
				if (event.target === this.stage) {
					this.pendingTextClick = null;
					this.lastTextClick = null;
					if (!event.evt.shiftKey) this.clearSelection();
					this.marqueeStart = [worldX, worldY];
					this.callbacks.onMarqueeChange?.(true);
					this.marqueeRect.setAttrs({
						x: worldX,
						y: worldY,
						width: 0,
						height: 0,
						visible: true,
					});
					this.overlayLayer.batchDraw();
				} else {
					this.registerTransformerTextClick(event.target);
				}
				return;
			}

			this.startDrawing(worldX, worldY);
		});

		this.stage.on("mousemove touchmove", (event) => {
			const pointer = this.stage.getPointerPosition();
			if (!pointer) return;

			if (this.isPanning) {
				const dx = pointer.x - this.panLastPointer[0];
				const dy = pointer.y - this.panLastPointer[1];
				this.panLastPointer = [pointer.x, pointer.y];
				this.camera = {
					...this.camera,
					x: this.camera.x + dx,
					y: this.camera.y + dy,
				};
				this.applyCamera();
				this.callbacks.onCameraChange?.({ ...this.camera });
				return;
			}

			if (this.isErasing) {
				this.sweepEraserAt(pointer.x, pointer.y);
				return;
			}

			const [worldX, worldY] = this.pointerToWorld(pointer.x, pointer.y);

			if (this.marqueeStart) {
				const minX = Math.min(this.marqueeStart[0], worldX);
				const minY = Math.min(this.marqueeStart[1], worldY);
				const width = Math.abs(worldX - this.marqueeStart[0]);
				const height = Math.abs(worldY - this.marqueeStart[1]);
				this.marqueeRect.setAttrs({ x: minX, y: minY, width, height });
				this.overlayLayer.batchDraw();
				return;
			}

			if (this.draftElement) this.updateDrawing(worldX, worldY, event.evt.shiftKey);
		});

		this.stage.on("mouseup touchend", () => {
			if (this.textPointerDown) {
				const start = this.textPointerDown;
				this.textPointerDown = null;
				const pointer = this.stage.getPointerPosition();
				if (pointer && Math.hypot(pointer.x - start[0], pointer.y - start[1]) < 8 && this.tool === "text") {
					this.openTextAtScreenPoint(pointer.x, pointer.y);
				}
			}
			this.finishPendingTextClick();
			this.finishActivePointerInteractions();
		});

		this.stage.on("mouseleave", () => {
			this.textPointerDown = null;
			this.pendingTextClick = null;
			this.finishActivePointerInteractions();
		});
	}

	private finishActivePointerInteractions(): void {
		if (this.isPanning) {
			this.isPanning = false;
			this.updateCursor();
		}
		if (this.isErasing) this.finishErasing();
		if (this.marqueeStart) this.finishMarqueeSelection();
		if (this.draftElement) this.finishDrawing();
	}

	private openTextAtScreenPoint(screenX: number, screenY: number): void {
		const hit = this.stage.getIntersection({ x: screenX, y: screenY });
		const hitId = this.elementIdFromNode(hit);
		const existing = hitId ? this.elementMap.get(hitId) : undefined;
		if (existing?.type === "text" && !existing.locked) {
			this.requestTextEdit(existing);
			return;
		}
		const [worldX, worldY] = this.pointerToWorld(screenX, screenY);
		this.callbacks.onTextEditRequest?.({
			elementId: null,
			worldX,
			worldY,
			screenX,
			screenY,
			initialText: "",
			fontSize: this.style.fontSize,
			color: this.style.stroke,
			bold: this.style.bold,
			italic: this.style.italic,
			underline: this.style.underline,
			strike: this.style.strike,
			zoom: this.camera.zoom,
		});
	}

	private bindForwardedStageEvents(): void {
		const root = this.container.parentElement;
		if (!root) return;
		this.eventRoot = root;
		root.addEventListener("mousedown", this.onForwardMouse);
		root.addEventListener("mousemove", this.onForwardMouse);
		root.addEventListener("mouseup", this.onForwardMouse);
		root.addEventListener("mouseleave", this.onForwardMouseLeave);
		root.addEventListener("wheel", this.onForwardWheel, { passive: false });
		root.addEventListener("touchstart", this.onForwardTouch, { passive: false });
		root.addEventListener("touchmove", this.onForwardTouch, { passive: false });
		root.addEventListener("touchend", this.onForwardTouch, { passive: false });
		root.addEventListener("touchcancel", this.onForwardTouch, { passive: false });
	}

	private canForwardStageEvent(event: Event): boolean {
		if (!this.active || this.destroyed || this.rightPanPointerId !== null) return false;
		const target = event.target;
		if (!(target instanceof Node)) return false;
		if (target === this.stage.content || this.stage.content.contains(target)) return false;
		if (target instanceof Element) {
			if (event.type === "wheel") {
				return !target.closest("input, textarea, select, [contenteditable='true']");
			}
			if (target.closest("input, textarea, select, button, a, [contenteditable='true'], [role='alert']")) return false;
			const media = target.closest("[data-omega-canvas-media]");
			if (media) {
				if (target.closest("audio, video, [role='slider']")) return false;
				if (!this.spacePressed && !(event instanceof MouseEvent && event.button === 1)) {
					if (this.forwardingMouse) return true;
					if (!(event instanceof MouseEvent) || !this.hitElementAtClientPoint(event.clientX, event.clientY)) return false;
				}
			}
		}
		return true;
	}

	private onForwardMouse = (event: MouseEvent): void => {
		if (!this.canForwardStageEvent(event)) return;
		if (event.type === "mousedown") this.forwardingMouse = true;
		const forwarded = new MouseEvent(event.type, {
			bubbles: true,
			cancelable: true,
			view: window,
			detail: event.detail,
			screenX: event.screenX,
			screenY: event.screenY,
			clientX: event.clientX,
			clientY: event.clientY,
			ctrlKey: event.ctrlKey,
			shiftKey: event.shiftKey,
			altKey: event.altKey,
			metaKey: event.metaKey,
			button: event.button,
			buttons: event.buttons,
			relatedTarget: event.relatedTarget,
		});
		this.stage.content.dispatchEvent(forwarded);
		if (forwarded.defaultPrevented) event.preventDefault();
		const cursor = this.stage.content.style.cursor;
		const surface = this.container.parentElement;
		if (surface) {
			if (cursor) surface.style.cursor = cursor;
			else this.updateCursor();
		}
		if (event.type === "mouseup") this.forwardingMouse = false;
	};

	private onForwardMouseLeave = (event: MouseEvent): void => {
		if (!this.active || this.destroyed) return;
		this.forwardingMouse = false;
		const forwarded = new MouseEvent("mouseleave", {
			bubbles: false,
			cancelable: false,
			view: window,
			clientX: event.clientX,
			clientY: event.clientY,
		});
		this.stage.content.dispatchEvent(forwarded);
	};

	private onForwardWheel = (event: WheelEvent): void => {
		if (!this.canForwardStageEvent(event)) return;
		const forwarded = new WheelEvent("wheel", {
			bubbles: true,
			cancelable: true,
			view: window,
			clientX: event.clientX,
			clientY: event.clientY,
			screenX: event.screenX,
			screenY: event.screenY,
			deltaX: event.deltaX,
			deltaY: event.deltaY,
			deltaZ: event.deltaZ,
			deltaMode: event.deltaMode,
			ctrlKey: event.ctrlKey,
			shiftKey: event.shiftKey,
			altKey: event.altKey,
			metaKey: event.metaKey,
		});
		event.preventDefault();
		this.stage.content.dispatchEvent(forwarded);
	};

	private onForwardTouch = (event: TouchEvent): void => {
		if (!this.canForwardStageEvent(event)) return;
		try {
			const forwarded = new TouchEvent(event.type, {
				bubbles: true,
				cancelable: true,
				composed: true,
				touches: Array.from(event.touches),
				targetTouches: Array.from(event.targetTouches),
				changedTouches: Array.from(event.changedTouches),
				ctrlKey: event.ctrlKey,
				shiftKey: event.shiftKey,
				altKey: event.altKey,
				metaKey: event.metaKey,
			});
			this.stage.content.dispatchEvent(forwarded);
			if (forwarded.defaultPrevented) event.preventDefault();
		} catch {
			// Fall back to mouse/pointer events if the browser blocks TouchEvent construction.
		}
	};

	private bindWindowEvents(): void {
		window.addEventListener("keydown", this.onKeyDown);
		window.addEventListener("keyup", this.onKeyUp);
		window.addEventListener("blur", this.onWindowBlur);
		window.addEventListener("pointerdown", this.onRightPanPointerDown, true);
		window.addEventListener("pointermove", this.onRightPanPointerMove, true);
		window.addEventListener("pointerup", this.onRightPanPointerUp, true);
		window.addEventListener("pointercancel", this.onRightPanPointerUp, true);
		window.addEventListener("mousedown", this.onRightPanMouseDown, true);
		window.addEventListener("mousemove", this.onRightPanMouseMove, true);
		window.addEventListener("mouseup", this.onRightPanMouseUp, true);
		window.addEventListener("contextmenu", this.onContextMenuCapture, true);
	}

	private canStartRightPan(target: EventTarget | null): target is HTMLElement {
		const root = this.container.parentElement;
		if (!root || !(target instanceof HTMLElement) || !root.contains(target)) return false;
		return !target.closest("input, textarea, select, [contenteditable='true']");
	}

	private startRightPan(pointerId: number, clientX: number, clientY: number, event: Event, button: 1 | 2): void {
		if (!this.active || this.rightPanPointerId !== null) return;
		if (!this.canStartRightPan(event.target)) return;
		this.completeZoomAnimation();
		event.preventDefault();
		event.stopPropagation();
		this.rightPanPointerId = pointerId;
		this.activePanButton = button;
		this.rightPanLast = [clientX, clientY];
		this.rightPanStart = [clientX, clientY];
		this.rightPanMoved = false;
		this.rightPanSawContextMenu = false;
		this.suppressContextMenu = false;
		window.clearTimeout(this.suppressContextMenuTimer);
		if (pointerId >= 0) {
			try {
				this.eventRoot?.setPointerCapture(pointerId);
			} catch {
				// Pointer capture is optional; window listeners still receive the drag.
			}
		}
		this.updateCursor();
	}

	private moveRightPan(clientX: number, clientY: number): void {
		if (!this.rightPanLast || !this.rightPanStart) return;
		const dx = clientX - this.rightPanLast[0];
		const dy = clientY - this.rightPanLast[1];
		this.rightPanLast = [clientX, clientY];
		if (
			!this.rightPanMoved &&
			Math.hypot(clientX - this.rightPanStart[0], clientY - this.rightPanStart[1]) >= 3
		) {
			this.rightPanMoved = true;
		}
		if (dx === 0 && dy === 0) return;
		this.camera = {
			...this.camera,
			x: this.camera.x + dx,
			y: this.camera.y + dy,
		};
		this.applyCamera();
		this.callbacks.onCameraChange?.({ ...this.camera });
	}

	private finishRightPan(clientX: number, clientY: number): void {
		const pointerId = this.rightPanPointerId;
		const button = this.activePanButton;
		const moved = this.rightPanMoved;
		const openContextMenu = button === 2 && !moved && this.rightPanSawContextMenu;
		this.rightPanPointerId = null;
		this.activePanButton = null;
		this.rightPanLast = null;
		this.rightPanStart = null;
		this.rightPanMoved = false;
		this.rightPanSawContextMenu = false;
		if (pointerId !== null && pointerId >= 0) {
			try {
				if (this.eventRoot?.hasPointerCapture(pointerId)) this.eventRoot.releasePointerCapture(pointerId);
			} catch {
				// Ignore unavailable pointer capture cleanup.
			}
		}
		if (button === 2 && moved) {
			this.suppressContextMenu = true;
			window.clearTimeout(this.suppressContextMenuTimer);
			this.suppressContextMenuTimer = window.setTimeout(() => {
				this.suppressContextMenu = false;
			}, 100);
		}
		this.updateCursor();
		if (!openContextMenu) return;
		const target = document.elementFromPoint(clientX, clientY);
		target?.dispatchEvent(new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			clientX,
			clientY,
			button: 2,
		}));
	}

	private onRightPanPointerDown = (event: PointerEvent): void => {
		const button = event.button === 2 || (event.buttons & 2) !== 0
			? 2
			: event.button === 1 || (event.buttons & 4) !== 0 ? 1 : null;
		if (button === null) return;
		this.startRightPan(event.pointerId, event.clientX, event.clientY, event, button);
	};

	private onRightPanPointerMove = (event: PointerEvent): void => {
		if (this.rightPanPointerId === null || this.rightPanPointerId < 0 || event.pointerId !== this.rightPanPointerId) return;
		event.preventDefault();
		event.stopPropagation();
		this.moveRightPan(event.clientX, event.clientY);
	};

	private onRightPanPointerUp = (event: PointerEvent): void => {
		if (this.rightPanPointerId === null || this.rightPanPointerId < 0 || event.pointerId !== this.rightPanPointerId) return;
		event.stopPropagation();
		this.finishRightPan(event.clientX, event.clientY);
	};

	private onRightPanMouseDown = (event: MouseEvent): void => {
		const button = event.button === 2 || (event.buttons & 2) !== 0
			? 2
			: event.button === 1 || (event.buttons & 4) !== 0 ? 1 : null;
		if (button === null) return;
		this.startRightPan(-1, event.clientX, event.clientY, event, button);
	};

	private onRightPanMouseMove = (event: MouseEvent): void => {
		if (this.rightPanPointerId !== -1) return;
		event.preventDefault();
		event.stopPropagation();
		this.moveRightPan(event.clientX, event.clientY);
	};

	private onRightPanMouseUp = (event: MouseEvent): void => {
		if (this.rightPanPointerId !== -1) return;
		event.stopPropagation();
		this.finishRightPan(event.clientX, event.clientY);
	};

	private onContextMenuCapture = (event: MouseEvent): void => {
		if (this.rightPanPointerId !== null && this.activePanButton === 2) {
			this.rightPanSawContextMenu = true;
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		if (!this.suppressContextMenu) return;
		event.preventDefault();
		event.stopPropagation();
		this.suppressContextMenu = false;
		window.clearTimeout(this.suppressContextMenuTimer);
	};

	private onWindowBlur = (): void => {
		this.spacePressed = false;
		this.isPanning = false;
		this.rightPanPointerId = null;
		this.activePanButton = null;
		this.rightPanLast = null;
		this.rightPanStart = null;
		this.rightPanMoved = false;
		this.rightPanSawContextMenu = false;
		this.updateCursor();
	};

	private hasOpenModal(): boolean {
		return typeof document !== "undefined" && document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
	}

	private onKeyDown = (event: KeyboardEvent): void => {
		if (!this.active) return;
		const target = event.target as HTMLElement | null;
		if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
		if (this.hasOpenModal()) return;
		if (!this.canEdit) return;

		if (event.code === "Space" && !this.spacePressed) {
			this.spacePressed = true;
			this.updateCursor();
			return;
		}

		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
			event.preventDefault();
			if (event.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y") {
			event.preventDefault();
			this.redo();
			return;
		}
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
			event.preventDefault();
			this.duplicateSelected();
			return;
		}

		if (event.key === "Delete" || event.key === "Backspace") {
			if (this.selectedIds.size > 0) {
				event.preventDefault();
				this.deleteSelected();
			}
			return;
		}
		if (event.key === "Escape") {
			this.clearSelection();
			this.setTool("select");
			return;
		}

		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const shortcutMap: Record<string, CanvasTool> = {
			v: "select",
			p: "freedraw",
			r: "rectangle",
			o: "ellipse",
			d: "diamond",
			l: "line",
			a: "arrow",
			t: "text",
			e: "eraser",
		};
		const mapped = shortcutMap[event.key.toLowerCase()];
		if (mapped) this.setTool(mapped);
	};

	private onKeyUp = (event: KeyboardEvent): void => {
		if (event.code === "Space") {
			this.spacePressed = false;
			this.updateCursor();
		}
	};

	private markEraseTarget(id: string): void {
		const element = this.elementMap.get(id);
		if (this.pendingEraseIds.has(id) || element?.locked) return;
		this.pendingEraseIds.add(id);
		const node = this.nodeMap.get(id);
		if (node && element) {
			node.opacity((element.opacity / 100) * 0.35);
			this.sceneLayer.batchDraw();
		}
	}

	private sweepEraserAt(screenX: number, screenY: number): void {
		const previous = this.eraseLastPointer ?? [screenX, screenY];
		this.eraseLastPointer = [screenX, screenY];
		const distance = Math.hypot(screenX - previous[0], screenY - previous[1]);
		const steps = Math.max(1, Math.ceil(distance / 10));

		for (let step = 0; step <= steps; step += 1) {
			const t = steps === 1 ? 1 : step / steps;
			const sampleX = previous[0] + (screenX - previous[0]) * t;
			const sampleY = previous[1] + (screenY - previous[1]) * t;
			const hit = this.stage.getIntersection({ x: sampleX, y: sampleY });
			const hitId = this.elementIdFromNode(hit);
			if (hitId) this.markEraseTarget(hitId);
		}
	}

	private finishErasing(): void {
		this.isErasing = false;
		this.eraseLastPointer = null;
		if (this.pendingEraseIds.size === 0) return;
		const erased = new Set(this.pendingEraseIds);
		this.pendingEraseIds.clear();
		const remaining = this.state.elements.filter((element) => !erased.has(element.id));
		for (const id of erased) this.selectedIds.delete(id);
		this.commitElements(remaining);
		this.syncTransformer();
		this.callbacks.onSelectionChange?.([...this.selectedIds]);
	}

	private finishMarqueeSelection(): void {
		const box = {
			x: this.marqueeRect.x(),
			y: this.marqueeRect.y(),
			width: this.marqueeRect.width(),
			height: this.marqueeRect.height(),
		};
		this.marqueeStart = null;
		this.marqueeRect.visible(false);
		this.callbacks.onMarqueeChange?.(false);

		if (box.width > 4 || box.height > 4) {
			for (const element of this.state.elements) {
				if (element.locked) continue;
				const node = this.nodeMap.get(element.id);
				const bounds = node
					? node.getClientRect({ relativeTo: this.sceneLayer })
					: {
							x: element.x,
							y: element.y,
							width: Math.max(1, Math.abs(element.width)),
							height: Math.max(1, Math.abs(element.height)),
						};
				const intersects =
					bounds.x <= box.x + box.width &&
					bounds.x + bounds.width >= box.x &&
					bounds.y <= box.y + box.height &&
					bounds.y + bounds.height >= box.y;
				if (intersects) this.selectedIds.add(element.id);
			}
			this.syncTransformer();
			this.callbacks.onSelectionChange?.([...this.selectedIds]);
		}
		this.overlayLayer.batchDraw();
	}

	private startDrawing(worldX: number, worldY: number): void {
		const type = this.tool;
		if (
			type !== "freedraw" &&
			type !== "rectangle" &&
			type !== "ellipse" &&
			type !== "diamond" &&
			type !== "line" &&
			type !== "arrow"
		) return;
		if (this.state.elements.length >= CANVAS_MAX_ELEMENTS) return;

		this.draftOrigin = [worldX, worldY];
		this.draftElement = {
			id: createElementId(),
			type,
			x: worldX,
			y: worldY,
			width: 1,
			height: 1,
			rotation: 0,
			stroke: this.style.stroke,
			fill: type === "freedraw" || type === "line" || type === "arrow" ? "transparent" : this.style.fill,
			strokeWidth: this.style.strokeWidth,
			strokeStyle: this.style.strokeStyle,
			fillStyle: this.style.fillStyle,
			roughness: type === "freedraw" ? 0 : this.style.roughness,
			opacity: this.style.opacity,
			seed: createSeed(),
			...(type === "freedraw" ? { points: [[0, 0] as CanvasPoint] } : {}),
			...(type === "line" || type === "arrow"
				? { points: [[0, 0] as CanvasPoint, [0, 0] as CanvasPoint] }
				: {}),
		};

		this.previewShape.setAttrs({
			x: worldX,
			y: worldY,
			opacity: this.style.opacity / 100,
			visible: true,
		});
		this.overlayLayer.batchDraw();
	}

	private updateDrawing(worldX: number, worldY: number, shiftKey: boolean): void {
		if (!this.draftElement) return;
		const [originX, originY] = this.draftOrigin;

		if (this.draftElement.type === "freedraw") {
			const points = this.draftElement.points ?? [[0, 0] as CanvasPoint];
			if (points.length >= CANVAS_MAX_POINTS) return;
			const relX = Math.round((worldX - this.draftElement.x) * 10) / 10;
			const relY = Math.round((worldY - this.draftElement.y) * 10) / 10;
			const last = points[points.length - 1];
			if (last && Math.hypot(relX - last[0], relY - last[1]) < 1.5) return;
			const nextPoints: CanvasPoint[] = [...points, [relX, relY]];
			const bounds = computeCanvasPointsBounds(nextPoints);
			this.draftElement = {
				...this.draftElement,
				points: nextPoints,
				width: bounds.width,
				height: bounds.height,
			};
			this.overlayLayer.batchDraw();
			return;
		}

		if (this.draftElement.type === "line" || this.draftElement.type === "arrow") {
			let dx = worldX - originX;
			let dy = worldY - originY;
			if (shiftKey) {
				const length = Math.hypot(dx, dy);
				const snappedAngle = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
				dx = length * Math.cos(snappedAngle);
				dy = length * Math.sin(snappedAngle);
			}
			const nextPoints: CanvasPoint[] = [
				[0, 0],
				[Math.round(dx * 10) / 10, Math.round(dy * 10) / 10],
			];
			const bounds = computeCanvasPointsBounds(nextPoints);
			this.draftElement = {
				...this.draftElement,
				points: nextPoints,
				width: bounds.width,
				height: bounds.height,
			};
			this.overlayLayer.batchDraw();
			return;
		}

		let dx = worldX - originX;
		let dy = worldY - originY;
		if (shiftKey) {
			const size = Math.max(Math.abs(dx), Math.abs(dy));
			dx = (dx < 0 ? -1 : 1) * size;
			dy = (dy < 0 ? -1 : 1) * size;
		}
		const x = dx < 0 ? originX + dx : originX;
		const y = dy < 0 ? originY + dy : originY;
		const width = Math.max(1, Math.abs(dx));
		const height = Math.max(1, Math.abs(dy));

		this.draftElement = {
			...this.draftElement,
			x,
			y,
			width,
			height,
		};
		this.previewShape.position({ x, y });
		this.overlayLayer.batchDraw();
	}

	private finishDrawing(): void {
		const draft = this.draftElement;
		this.draftElement = null;
		this.previewShape.visible(false);
		this.overlayLayer.batchDraw();
		if (!draft) return;

		if (draft.type === "freedraw") {
			const rawPoints = draft.points ?? [];
			if (rawPoints.length === 0) return;
			const bounds = computeCanvasPointsBounds(rawPoints);
			const normalizedPoints: CanvasPoint[] = rawPoints.map(([px, py]) => [
				Math.round((px - bounds.minX) * 10) / 10,
				Math.round((py - bounds.minY) * 10) / 10,
			]);
			const committed: CanvasElement = {
				...draft,
				x: Math.round((draft.x + bounds.minX) * 10) / 10,
				y: Math.round((draft.y + bounds.minY) * 10) / 10,
				width: Math.round(bounds.width * 10) / 10,
				height: Math.round(bounds.height * 10) / 10,
				points: normalizedPoints,
			};
			this.commitElements([...this.state.elements, committed]);
			return;
		}

		if (draft.type === "line" || draft.type === "arrow") {
			const points = draft.points ?? [];
			if (points.length < 2 || Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]) < 4) return;
			const bounds = computeCanvasPointsBounds(points);
			const normalizedPoints: CanvasPoint[] = points.map(([px, py]) => [
				Math.round((px - bounds.minX) * 10) / 10,
				Math.round((py - bounds.minY) * 10) / 10,
			]);
			const committed: CanvasElement = {
				...draft,
				x: Math.round((draft.x + bounds.minX) * 10) / 10,
				y: Math.round((draft.y + bounds.minY) * 10) / 10,
				width: Math.round(bounds.width * 10) / 10,
				height: Math.round(bounds.height * 10) / 10,
				points: normalizedPoints,
			};
			this.commitElements([...this.state.elements, committed]);
			return;
		}

		if (draft.width < 4 && draft.height < 4) return;
		this.commitElements([...this.state.elements, draft]);
	}

	private updateCursor(): void {
		const panning = this.isPanning || this.rightPanPointerId !== null;
		const surface = this.container.parentElement ?? this.container;
		surface.style.cursor = this.canEdit
			? cursorValue(this.tool, panning, this.spacePressed)
			: panning ? "grabbing" : "default";
	}
}
