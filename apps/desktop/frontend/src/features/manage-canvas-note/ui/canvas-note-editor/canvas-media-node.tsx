import { createEffect, createMemo, createSignal, Match, onCleanup, Show, Switch, type Component } from "solid-js";
import type { CanvasElement } from "@/entities/note";
import { isDesktopRuntime } from "@/shared/lib/desktop";
import type { TranslationKey } from "@/shared/lib/i18n";
import NoteAudioPlayer from "@/pages/notes/ui/note-audio-player";
import NoteVideoPlayer from "@/pages/notes/ui/note-video-player";
import MediaPositioningActions from "@/pages/notes/ui/media-positioning-actions";
import { readMediaSource } from "@/pages/notes/model/media-import";
import { resolveNoteImageSource } from "@/pages/notes/model/note-image-url";
import { styles } from "./style.css.ts";

type Point = { x: number; y: number; width: number; height: number };
type Interaction = {
	kind: "move" | "resize";
	pointerId: number;
	startX: number;
	startY: number;
	initial: Point;
	aspect: number;
	additive: boolean;
	wasSingleSelected: boolean;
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
	zoom: number;
	t: (key: TranslationKey) => string;
	onSelect: (id: string, additive: boolean) => void;
	onContextMenu: (id: string, clientX: number, clientY: number) => void;
	onTransform: (id: string, patch: Partial<CanvasElement>) => void;
	onTransformPreview: (id: string, target: { x: number; y: number; width: number; height: number }) => void;
	onTransformEnd: () => void;
	onVolumeChange: (id: string, volume: number) => void;
	onVideoAspect: (id: string, aspect: number) => void;
	hasShapeAtPoint: (clientX: number, clientY: number) => boolean;
	onConfirm: () => void;
	onDelete: (id: string) => void;
};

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
	};

	const canInteract = () => props.editable && props.tool === "select" && !props.locked;

	const beginInteraction = (event: PointerEvent, kind: Interaction["kind"]) => {
		if (!canInteract() || event.button !== 0) return;
		const element = props.element;
		const additive = event.shiftKey;
		const wasSingleSelected = props.showActions;
		event.preventDefault();
		event.stopPropagation();
		props.onSelect(element.id, additive);
		interaction = {
			kind,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			initial: {
				x: element.x,
				y: element.y,
				width: element.width,
				height: element.height,
			},
			aspect: element.height > 0 ? element.width / element.height : 1,
			additive,
			wasSingleSelected,
		};
		setPreview({ ...interaction.initial });
		try {
			root?.setPointerCapture(event.pointerId);
		} catch {
			// Synthetic or already released pointers cannot be captured; the interaction still works.
		}
	};

	const onPointerMove = (event: PointerEvent) => {
		if (!interaction || interaction.pointerId !== event.pointerId) return;
		const dx = (event.clientX - interaction.startX) / Math.max(0.01, props.zoom);
		const dy = (event.clientY - interaction.startY) / Math.max(0.01, props.zoom);
		const next = (() => {
			if (interaction.kind === "move") {
				return {
					...interaction.initial,
					x: interaction.initial.x + dx,
					y: interaction.initial.y + dy,
				};
			}
			if (props.element.type === "audio") {
				return {
					...interaction.initial,
					width: Math.max(180, interaction.initial.width + dx),
				};
			}
			const aspect = interaction.aspect || 1;
			const width = Math.max(40, interaction.initial.width + dx);
			return {
				...interaction.initial,
				width,
				height: width / aspect,
			};
		})();
		setPreview(next);
		props.onTransformPreview(props.element.id, next);
	};

	const finishInteraction = (event: PointerEvent) => {
		if (!interaction || interaction.pointerId !== event.pointerId) return;
		const current = preview();
		const completed = interaction;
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
		if (Object.keys(patch).length) {
			props.onTransform(element.id, patch);
			props.onTransformEnd();
			return;
		}
		props.onTransformEnd();
		if (completed.kind === "move" && completed.wasSingleSelected && !completed.additive) {
			props.onSelect(element.id, true);
		}
	};

	const handlePointerDown = (event: PointerEvent) => {
		if (props.editable && props.tool === "eraser") {
			if (props.locked) return;
			event.preventDefault();
			event.stopPropagation();
			props.onDelete(props.element.id);
			return;
		}
		if (props.locked || !canInteract()) return;
		if (props.element.type === "image") {
			if (props.hasShapeAtPoint(event.clientX, event.clientY)) return;
			beginInteraction(event, "move");
		}
	};

	const handleVideoMetadata = (event: Event & { currentTarget: HTMLVideoElement }) => {
		const video = event.currentTarget;
		if (!video.videoWidth || !video.videoHeight || props.element.type !== "video") return;
		props.onVideoAspect(props.element.id, video.videoWidth / video.videoHeight);
	};

	const handleVolumeChange = (volume: number) => {
		if (props.element.type === "audio") props.onVolumeChange(props.element.id, volume);
	};

	const handleResizeKeyDown = (event: KeyboardEvent) => {
		if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
		event.preventDefault();
		const element = props.element;
		const amount = event.shiftKey ? 10 : 1;
		const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -amount : amount;
		if (element.type === "audio") {
			const width = Math.max(180, element.width + delta);
			if (width !== element.width) props.onTransform(element.id, { width: Math.round(width * 10) / 10 });
			return;
		}
		const aspect = element.height > 0 ? element.width / element.height : 1;
		const width = Math.max(40, element.width + delta);
		if (width === element.width) return;
		props.onTransform(element.id, {
			width: Math.round(width * 10) / 10,
			height: Math.round((width / aspect) * 10) / 10,
		});
	};

	return (
		<div
			ref={root}
			data-omega-canvas-media={props.element.type}
			class={styles.mediaNode}
			classList={{
				[styles.mediaNodeSelected]: props.selected,
				[styles.mediaLocked]: !props.interactive,
			}}
			style={{
				left: `${currentPoint().x}px`,
				top: `${currentPoint().y}px`,
				width: `${currentPoint().width}px`,
				height: `${currentPoint().height}px`,
				opacity: props.element.opacity / 100,
				"pointer-events": props.interactive ? "auto" : "none",
			}}
			onPointerDown={handlePointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={finishInteraction}
			onPointerCancel={finishInteraction}
			onContextMenu={(event) => {
				event.preventDefault();
				event.stopPropagation();
				props.onContextMenu(props.element.id, event.clientX, event.clientY);
			}}
		>
			<Show when={canInteract() && props.element.type !== "image"}>
				<button
					type="button"
					class={styles.mediaGrip}
					aria-label={props.t("canvasMoveMedia")}
					title={props.t("canvasMoveMedia")}
					onPointerDown={(event) => beginInteraction(event, "move")}
				>
					<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<circle cx="8" cy="6" r="2" /><circle cx="16" cy="6" r="2" />
						<circle cx="8" cy="12" r="2" /><circle cx="16" cy="12" r="2" />
						<circle cx="8" cy="18" r="2" /><circle cx="16" cy="18" r="2" />
					</svg>
				</button>
			</Show>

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
					<div class={styles.mediaPlayer}>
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
					<div class={styles.mediaPlayer}>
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

			<Show when={props.editable && props.tool === "eraser" && !props.locked}>
				<div
					class={styles.mediaEraseHit}
					onPointerDown={(event) => {
						event.preventDefault();
						event.stopPropagation();
						props.onDelete(props.element.id);
					}}
				/>
			</Show>

			<Show when={props.showActions && !props.locked}>
				<MediaPositioningActions
					x={0}
					width={currentPoint().width}
					pageWidth={currentPoint().width}
					audio={props.element.type === "audio"}
					unbounded
					t={props.t}
					onConfirm={props.onConfirm}
					onDelete={() => props.onDelete(props.element.id)}
					onResize={(event) => beginInteraction(event, "resize")}
					onResizeKeyDown={handleResizeKeyDown}
				/>
			</Show>
		</div>
	);
};

export default CanvasMediaNode;
