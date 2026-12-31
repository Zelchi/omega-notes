import { createEffect, createMemo, createSignal, For, Match, onCleanup, Show, Switch, type Component } from "solid-js";
import type { CanvasElement } from "@/entities/note";
import { cx } from "@/shared/lib/classes";
import { isDesktopRuntime } from "@/shared/lib/desktop";
import type { TranslationKey } from "@/shared/lib/i18n";
import NoteAudioPlayer from "@/pages/notes/ui/note-audio-player";
import NoteVideoPlayer from "@/pages/notes/ui/note-video-player";
import { readMediaSource } from "@/pages/notes/model/media-import";
import { resolveNoteImageSource } from "@/pages/notes/model/note-image-url";
import { styles } from "./style.css.ts";

type Point = { x: number; y: number; width: number; height: number; rotation: number };
type ResizeAnchor = { sx: -1 | 0 | 1; sy: -1 | 0 | 1 };
type Interaction = {
	kind: "move" | "resize" | "rotate";
	pointerId: number;
	startX: number;
	startY: number;
	initial: Point;
	aspect: number;
	additive: boolean;
	anchor?: ResizeAnchor;
	startAngle?: number;
	centerX?: number;
	centerY?: number;
};

type Props = {
	vaultId: string;
	element: CanvasElement;
	editable: boolean;
	tool: string;
	interactive: boolean;
	selected: boolean;
	showActions: boolean;
	locked: boolean;
	previewed?: boolean;
	zoom: number;
	t: (key: TranslationKey) => string;
	onSelect: (id: string, additive: boolean, clientX?: number, clientY?: number) => string | null | void;
	onContextMenu: (id: string, clientX: number, clientY: number) => void;
	onTransform: (id: string, patch: Partial<CanvasElement>) => void;
	onTransformPreview: (id: string, target: Point) => void;
	onTransformEnd: () => void;
	onVolumeChange: (id: string, volume: number) => void;
	onVideoAspect: (id: string, aspect: number) => void;
	hasShapeAtPoint: (clientX: number, clientY: number) => boolean;
	onDelete: (id: string) => void;
};

const handlePosition = (key: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w") => {
	const positions: Record<typeof key, Record<string, string>> = {
		nw: { left: "-4px", top: "-4px" },
		n: { left: "calc(50% - 4px)", top: "-4px" },
		ne: { right: "-4px", top: "-4px" },
		e: { right: "-4px", top: "calc(50% - 4px)" },
		se: { right: "-4px", bottom: "-4px" },
		s: { left: "calc(50% - 4px)", bottom: "-4px" },
		sw: { left: "-4px", bottom: "-4px" },
		w: { left: "-4px", top: "calc(50% - 4px)" },
	};
	return positions[key];
};

const RESIZE_HANDLES = [
	{ key: "nw", sx: -1, sy: -1, cursor: "nwse-resize" },
	{ key: "n", sx: 0, sy: -1, cursor: "ns-resize" },
	{ key: "ne", sx: 1, sy: -1, cursor: "nesw-resize" },
	{ key: "e", sx: 1, sy: 0, cursor: "ew-resize" },
	{ key: "se", sx: 1, sy: 1, cursor: "nwse-resize" },
	{ key: "s", sx: 0, sy: 1, cursor: "ns-resize" },
	{ key: "sw", sx: -1, sy: 1, cursor: "nesw-resize" },
	{ key: "w", sx: -1, sy: 0, cursor: "ew-resize" },
] as const;

const resizeHandlesFor = (type: CanvasElement["type"]) =>
	type === "audio" ? RESIZE_HANDLES.filter((handle) => handle.key === "w" || handle.key === "e") : RESIZE_HANDLES;

const CanvasMediaNode: Component<Props> = (props) => {
	const [source, setSource] = createSignal("");
	const [sourceFailed, setSourceFailed] = createSignal(false);
	const [preview, setPreview] = createSignal<Point>();
	let root: HTMLDivElement | undefined;
	let interaction: Interaction | undefined;

	const elementType = createMemo(() => props.element.type);
	const sourceKey = createMemo(() => {
		const element = props.element;
		if (element.type === "image") return element.dataUrl ?? element.imageId ?? "";
		if (element.type === "audio") return element.dataUrl ?? element.audioId ?? "";
		return element.dataUrl ?? element.videoId ?? "";
	});

	createEffect(() => {
		const type = elementType();
		const key = sourceKey();
		setSource("");
		setSourceFailed(false);
		if (!key) {
			setSourceFailed(true);
			return;
		}
		if (key.startsWith("data:")) {
			setSource(key);
			return;
		}
		if (type === "image") {
			const next = resolveNoteImageSource(key, props.vaultId, isDesktopRuntime());
			if (next) setSource(next);
			else setSourceFailed(true);
			return;
		}
		if (!isDesktopRuntime()) {
			setSourceFailed(true);
			return;
		}
		if (type !== "audio" && type !== "video") return;
		let active = true;
		void readMediaSource(key, type)
			.then((value) => {
				if (active) setSource(value);
			})
			.catch((error) => {
				console.error(error);
				if (active) setSourceFailed(true);
			});
		onCleanup(() => { active = false; });
	});

	const currentPoint = (): Point => preview() ?? {
		x: props.element.x,
		y: props.element.y,
		width: props.element.width,
		height: props.element.height,
		rotation: props.element.rotation ?? 0,
	};

	const pointerEnabled = () => props.interactive && !props.locked;
	const lockedPlayerControls = () => props.locked && props.interactive && (props.element.type === "audio" || props.element.type === "video");
	const canInteract = () => props.editable && props.tool === "select" && !props.locked;
	const isInteractiveControlTarget = (target: EventTarget | null) =>
		target instanceof Element
		&& target.closest("button, input, select, textarea, a, [role='slider']") !== null;
	const isTransformHandleTarget = (target: EventTarget | null) =>
		target instanceof Element && target.closest("[data-omega-media-handle]") !== null;

	const beginInteraction = (event: PointerEvent, kind: Interaction["kind"], anchor?: ResizeAnchor, smartSelect = false) => {
		if (!canInteract() || event.button !== 0) return;
		const element = props.element;
		const additive = event.shiftKey;
		event.preventDefault();
		event.stopPropagation();
		const selectedId = props.onSelect(
			element.id,
			additive,
			smartSelect ? event.clientX : undefined,
			smartSelect ? event.clientY : undefined,
		);
		if (smartSelect && selectedId && selectedId !== element.id) return;
		const initial: Point = {
			x: element.x,
			y: element.y,
			width: element.width,
			height: element.height,
			rotation: element.rotation ?? 0,
		};
		interaction = {
			kind,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			initial,
			aspect: element.height > 0 ? element.width / element.height : 1,
			additive,
			anchor,
		};
		if (kind === "rotate" && root) {
			const rect = root.getBoundingClientRect();
			interaction.centerX = rect.left + rect.width / 2;
			interaction.centerY = rect.top + rect.height / 2;
			interaction.startAngle = Math.atan2(event.clientY - interaction.centerY, event.clientX - interaction.centerX);
		}
		setPreview({ ...initial });
		try {
			root?.setPointerCapture(event.pointerId);
		} catch {
			// Synthetic or already released pointers cannot be captured; the interaction still works.
		}
	};

	const onPointerMove = (event: PointerEvent) => {
		if (!interaction || interaction.pointerId !== event.pointerId) return;
		const state = interaction;
		const dx = (event.clientX - state.startX) / Math.max(0.01, props.zoom);
		const dy = (event.clientY - state.startY) / Math.max(0.01, props.zoom);
		const next = (() => {
			if (state.kind === "move") {
				return {
					...state.initial,
					x: state.initial.x + dx,
					y: state.initial.y + dy,
				};
			}
			if (state.kind === "rotate") {
				const angle = Math.atan2(event.clientY - (state.centerY ?? event.clientY), event.clientX - (state.centerX ?? event.clientX));
				const delta = (angle - (state.startAngle ?? angle)) * 180 / Math.PI;
				return {
					...state.initial,
					rotation: Math.round((state.initial.rotation + delta) * 10) / 10,
				};
			}
			if (props.element.type === "audio") {
				const anchor = state.anchor ?? { sx: 1, sy: 0 };
				const sx = anchor.sx === 0 ? 1 : anchor.sx;
				const rad = (state.initial.rotation || 0) * Math.PI / 180;
				const cos = Math.cos(rad), sin = Math.sin(rad);
				const localDx = dx * cos + dy * sin;
				const width = Math.max(180, state.initial.width + localDx * sx);
				const deltaCenterLocalX = sx * (width - state.initial.width) / 2;
				const worldDeltaX = deltaCenterLocalX * cos;
				const worldDeltaY = deltaCenterLocalX * sin;
				const centerX = state.initial.x + state.initial.width / 2 + worldDeltaX;
				const centerY = state.initial.y + state.initial.height / 2 + worldDeltaY;
				return {
					...state.initial,
					x: Math.round((centerX - width / 2) * 10) / 10,
					y: Math.round((centerY - state.initial.height / 2) * 10) / 10,
					width,
					height: state.initial.height,
				};
			}
			const anchor = state.anchor ?? { sx: 1, sy: 1 };
			const aspect = state.aspect || 1;
			const rad = (state.initial.rotation || 0) * Math.PI / 180;
			const cos = Math.cos(rad), sin = Math.sin(rad);
			const localDx = dx * cos + dy * sin;
			const localDy = -dx * sin + dy * cos;
			const candidates: number[] = [];
			if (anchor.sx !== 0) candidates.push(state.initial.width + localDx * anchor.sx);
			if (anchor.sy !== 0) candidates.push((state.initial.height + localDy * anchor.sy) * aspect);
			const chosen = candidates.sort((a, b) => Math.abs(b - state.initial.width) - Math.abs(a - state.initial.width))[0] ?? state.initial.width;
			const width = Math.max(40, chosen);
			const height = width / aspect;
			const deltaCenterLocalX = anchor.sx * (width - state.initial.width) / 2;
			const deltaCenterLocalY = anchor.sy * (height - state.initial.height) / 2;
			const worldDeltaX = deltaCenterLocalX * cos - deltaCenterLocalY * sin;
			const worldDeltaY = deltaCenterLocalX * sin + deltaCenterLocalY * cos;
			const centerX = state.initial.x + state.initial.width / 2 + worldDeltaX;
			const centerY = state.initial.y + state.initial.height / 2 + worldDeltaY;
			return {
				...state.initial,
				x: Math.round((centerX - width / 2) * 10) / 10,
				y: Math.round((centerY - height / 2) * 10) / 10,
				width,
				height,
			};
		})();
		setPreview(next);
		props.onTransformPreview(props.element.id, next);
	};

	const finishInteraction = (event: PointerEvent) => {
		if (!interaction || interaction.pointerId !== event.pointerId) return;
		const current = preview();
		interaction = undefined;
		try {
			if (root?.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
		} catch {
			// Ignore an unavailable pointer capture during cleanup.
		}
		setPreview(undefined);
		if (!current) return;
		const element = props.element;
		const patch: Partial<CanvasElement> = {};
		if (Math.abs(current.x - element.x) > 0.01) patch.x = Math.round(current.x * 10) / 10;
		if (Math.abs(current.y - element.y) > 0.01) patch.y = Math.round(current.y * 10) / 10;
		if (Math.abs(current.width - element.width) > 0.01) patch.width = Math.round(current.width * 10) / 10;
		if (Math.abs(current.height - element.height) > 0.01) patch.height = Math.round(current.height * 10) / 10;
		if (Math.abs(current.rotation - (element.rotation ?? 0)) > 0.01) patch.rotation = Math.round(current.rotation * 10) / 10;
		if (Object.keys(patch).length) {
			props.onTransform(element.id, patch);
			props.onTransformEnd();
			return;
		}
		props.onTransformEnd();
	};

	const handlePointerDown = (event: PointerEvent) => {
		if (props.locked || !canInteract() || event.button !== 0) return;
		if (isTransformHandleTarget(event.target)) return;
		if (isInteractiveControlTarget(event.target)) {
			props.onSelect(props.element.id, event.shiftKey);
			return;
		}
		if (props.hasShapeAtPoint(event.clientX, event.clientY)) return;
		beginInteraction(event, "move", undefined, true);
	};

	const handleVideoMetadata = (event: Event & { currentTarget: HTMLVideoElement }) => {
		const video = event.currentTarget;
		if (!video.videoWidth || !video.videoHeight || props.element.type !== "video") return;
		props.onVideoAspect(props.element.id, video.videoWidth / video.videoHeight);
	};

	const handleVolumeChange = (volume: number) => {
		if (props.element.type === "audio") props.onVolumeChange(props.element.id, volume);
	};

	const capturePointerDown = { "oncapture:pointerdown": handlePointerDown };

	return (
		<div
			ref={root}
			{...capturePointerDown}
			data-omega-canvas-media={props.element.type}
			class={styles.mediaNode}
			classList={{
				[styles.mediaNodeSelected]: props.selected,
				[styles.mediaLocked]: !pointerEnabled(),
			}}
			style={{
				left: `${currentPoint().x}px`,
				top: `${currentPoint().y}px`,
				width: `${currentPoint().width}px`,
				height: `${currentPoint().height}px`,
				transform: `rotate(${currentPoint().rotation}deg)`,
				opacity: (props.element.opacity / 100) * (props.previewed ? 0.35 : 1),
				"pointer-events": pointerEnabled() ? "auto" : "none",
			}}
			onPointerMove={onPointerMove}
			onPointerUp={finishInteraction}
			onPointerCancel={finishInteraction}
			onLostPointerCapture={finishInteraction}
			onContextMenu={(event) => {
				event.preventDefault();
				event.stopPropagation();
				props.onContextMenu(props.element.id, event.clientX, event.clientY);
			}}
		>
			<Switch>
				<Match when={props.element.type === "image"}>
					<Show
						when={source()}
						fallback={<div class={styles.mediaFallback}>{sourceFailed() ? props.t("canvasMediaLoadFailed") : "…"}</div>}
					>
						<img
							class={styles.mediaImage}
							src={source()}
							alt=""
							draggable={false}
							onError={() => { setSource(""); setSourceFailed(true); }}
						/>
					</Show>
				</Match>
				<Match when={props.element.type === "audio"}>
					<div class={cx(styles.mediaPlayer, lockedPlayerControls() && styles.mediaPlayerLockedControls)}>
						<NoteAudioPlayer
							source={source()}
							sourceFailed={sourceFailed()}
							volume={props.element.volume ?? 0.5}
							hidden={false}
							t={props.t}
							onVolumeChange={handleVolumeChange}
						/>
					</div>
				</Match>
				<Match when={props.element.type === "video"}>
					<div class={cx(styles.mediaPlayer, lockedPlayerControls() && styles.mediaPlayerLockedControls)}>
						<NoteVideoPlayer
							source={source()}
							sourceFailed={sourceFailed()}
							hidden={false}
							t={props.t}
							onLoadedMetadata={handleVideoMetadata}
						/>
					</div>
				</Match>
			</Switch>

			<Show when={props.showActions && !props.locked && props.editable && props.tool === "select"}>
				<div
					class={styles.rotationHandle}
					data-omega-media-handle=""
					onPointerDown={(event) => beginInteraction(event, "rotate")}
				/>
				<For each={resizeHandlesFor(props.element.type)}>
					{(handle) => (
						<div
							class={styles.selectionHandle}
							data-omega-media-handle=""
							style={{ cursor: handle.cursor, ...(handlePosition(handle.key)) }}
							onPointerDown={(event) => beginInteraction(event, "resize", { sx: handle.sx, sy: handle.sy })}
						/>
					)}
				</For>
			</Show>

		</div>
	);
};

export default CanvasMediaNode;
