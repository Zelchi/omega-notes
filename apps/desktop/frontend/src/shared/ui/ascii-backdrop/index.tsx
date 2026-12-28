import { createContext, createEffect, onCleanup, Show, useContext, type Accessor, type Component } from "solid-js";
import type { BackgroundHandle, BackgroundPreset } from "asciify-engine/kit";
import type { BackgroundTheme } from "@/features/change-preferences";
import { cx } from "@/shared/lib/classes";
import { getBackgroundDensityLimit, getMatrixRainPosition, isBackgroundMarkVisible } from "./rendering";
import { isPageHidden, onPageVisibilityChange } from "@/shared/lib/page-visibility";
import { styles } from "./style.css.ts";

type Props = { theme?: BackgroundTheme; placement?: "titlebar" | "modal" };
const CODE_FALL_SPEED = 32;
const CODE_RAIN_MAX_DENSITY = 0.008 * 5;
const CODE_RAIN_SEED = Math.floor(Math.random() * 1_000_000);
const CODE_RAIN_EPOCH = typeof performance === "undefined" ? 0 : performance.now();
const CONSTELLATION_CELL_SIZE = 12;
const CONSTELLATION_LETTER_SPACING = 0.08;
const defaultBackgroundTheme: Accessor<BackgroundTheme> = () => "default";
const defaultBackgroundIntensity: Accessor<number> = () => 0.6;
const BackgroundThemeContext = createContext<Accessor<BackgroundTheme>>(defaultBackgroundTheme);
export const BackgroundThemeProvider = BackgroundThemeContext.Provider;
const BackgroundIntensityContext = createContext<Accessor<number>>(defaultBackgroundIntensity);
export const BackgroundIntensityProvider = BackgroundIntensityContext.Provider;

const tileScene = (scene: string, columns = 3, rows = 3): string => {
	const lines = scene.trim().split("\n").map((line) => line.replace(/\s+$/, ""));
	const width = Math.max(...lines.map((line) => line.length));
	return Array.from({ length: rows }, () =>
		lines.map((line) => Array.from({ length: columns }, () => line.padEnd(width)).join("")).join("\n"),
	).join("\n");
};

const randomAt = (seed: number) => {
	const value = Math.sin(seed * 12.9898) * 43758.5453;
	return value - Math.floor(value);
};

type MatrixMark = { character: string; column: number; seed: number; density: number; phaseOffset: number };
type ConstellationMark = { character: string; row: number; column: number; seed: number; density: number };

let cachedMatrixData: { columns: number; marks: MatrixMark[] } | undefined;
const getMatrixData = (): { columns: number; marks: MatrixMark[] } => {
	if (cachedMatrixData) return cachedMatrixData;
	const columns = 240;
	const marks: MatrixMark[] = [];
	for (let row = 0; row < 120; row++) {
		for (let column = 0; column < columns; column++) {
			const start = (column * 17 + Math.floor(column / 3) * 11) % 29;
			const length = (column * 7 + 13) % 17 + 6;
			const progress = (row - start + 29) % 29;
			if (progress >= length) continue;
			const glyph = (column * 13 + row * 7 + start) % 4;
			if (glyph === 0) continue;
			const seed = CODE_RAIN_SEED + row * columns + column;
			marks.push({
				character: glyph % 2 ? "1" : "0",
				column,
				seed,
				density: randomAt(seed),
				phaseOffset: randomAt(seed + 2),
			});
		}
	}
	// Sort by density ascending so each animation frame breaks early once density > densityLimit.
	marks.sort((a, b) => a.density - b.density);
	cachedMatrixData = { columns, marks };
	return cachedMatrixData;
};

let cachedConstellationData: { columns: number; rows: number; marks: ConstellationMark[] } | undefined;
const getConstellationData = (): { columns: number; rows: number; marks: ConstellationMark[] } => {
	if (cachedConstellationData) return cachedConstellationData;
	const constellationScene = tileScene(`
       *             .                 *            .
  .         *               .                 *
        .          .                  .
 *                 .          *              .
             *              .         *
   .                 *               .
       .         *          .                 *
 *            .                   .
         .               *                 .
   *              .                *
              .          .                 *
 .                   *          .
       *          .                    .
 .              .             *             .
         *             .                  *
    .                 *          .
 *              .                  .
          .             *               .
 .                *                .
      .                   .             *
	`, 4, 6);
	const lines = constellationScene.split("\n");
	const columns = Math.max(...lines.map((line) => line.length));
	const marks: ConstellationMark[] = [];
	for (let row = 0; row < lines.length; row++) {
		const line = lines[row]!;
		for (let column = 0; column < line.length; column++) {
			const character = line[column]!;
			if (character !== "*" && character !== ".") continue;
			const seed = row * line.length + column;
			marks.push({ character, row, column, seed, density: randomAt(CODE_RAIN_SEED + seed) });
		}
	}
	marks.sort((a, b) => a.density - b.density);
	cachedConstellationData = { columns, rows: lines.length, marks };
	return cachedConstellationData;
};

const codeFallDuration = () => typeof window === "undefined" ? 30 : Math.max(window.innerHeight / CODE_FALL_SPEED, 0.1);
const codeRainElapsed = () => typeof performance === "undefined" ? 0 : (performance.now() - CODE_RAIN_EPOCH) / 1000;

const prepareCanvasText = (
	pen: CanvasRenderingContext2D,
	width: number,
	height: number,
	fontSize: number,
	ink: string,
) => {
	pen.clearRect(0, 0, width, height);
	pen.font = `500 ${fontSize}px "SFMono-Regular", Consolas, "Liberation Mono", monospace`;
	pen.textAlign = "left";
	pen.textBaseline = "top";
	pen.fillStyle = ink;
};

const createMatrixPreset = (
	mountCanvas: typeof import("asciify-engine/kit")["mountCanvas"],
	intensity: Accessor<number>,
): BackgroundPreset => ({
	id: "omega-matrix",
	name: "Ômega Matrix",
	description: "The original code rain, rendered by the Asciify Engine canvas template.",
	cellSize: 12,
	speed: 1,
	cursor: false,
	mount: (context) => {
		const { columns: matrixColumns, marks: matrixMarks } = getMatrixData();
		let bounds = context.host.getBoundingClientRect();
		const updateBounds = () => { bounds = context.host.getBoundingClientRect(); };
		const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateBounds);
		resizeObserver?.observe(context.host);
		window.addEventListener("resize", updateBounds, { passive: true });
		const run = mountCanvas(context, (pen, width, height, _time, _mouse, frame) => {
			prepareCanvasText(pen, width, height, frame.fontSize, frame.ink);

			const viewportWidth = window.innerWidth;
			const viewportHeight = window.innerHeight;
			const duration = codeFallDuration();
			const elapsed = codeRainElapsed();
			const densityLimit = getBackgroundDensityLimit(intensity(), CODE_RAIN_MAX_DENSITY);

			for (let i = 0; i < matrixMarks.length; i++) {
				const mark = matrixMarks[i]!;
				if (!isBackgroundMarkVisible(mark.density, densityLimit)) break;
				const phase = (elapsed + mark.phaseOffset * duration) % duration;
				const position = getMatrixRainPosition(
					mark.column,
					matrixColumns,
					viewportWidth,
					viewportHeight,
					phase,
					duration,
					bounds,
				);
				pen.fillText(mark.character, position.x, position.y);
			}
		});
		if (!run) {
			resizeObserver?.disconnect();
			window.removeEventListener("resize", updateBounds);
			return null;
		}
		return {
			field: run.field,
			canvas: run.canvas,
			refresh: () => { updateBounds(); run.refresh(); },
			play: () => run.play(),
			pause: () => run.pause(),
			destroy: () => {
				resizeObserver?.disconnect();
				window.removeEventListener("resize", updateBounds);
				run.destroy();
			},
		};
	},
});

const createConstellationPreset = (
	mountCanvas: typeof import("asciify-engine/kit")["mountCanvas"],
	intensity: Accessor<number>,
	animationSeed: number,
): BackgroundPreset => ({
	id: "omega-constellation-canvas",
	name: "Ômega Constellation",
	description: "The original tiled star pattern, drawn by the Asciify Engine canvas template.",
	cellSize: CONSTELLATION_CELL_SIZE,
	speed: 1,
	cursor: false,
	mount: (context) => {
		const { columns: constellationColumns, rows: constellationRows, marks: constellationMarks } = getConstellationData();
		return mountCanvas(context, (pen, width, height, _time, _mouse, frame) => {
		prepareCanvasText(pen, width, height, frame.fontSize, frame.ink);

		const cellWidth = pen.measureText("M").width + frame.fontSize * CONSTELLATION_LETTER_SPACING;
		const left = (width - constellationColumns * cellWidth) / 2;
		const top = (height - constellationRows * frame.fontSize) / 2;
		const densityLimit = getBackgroundDensityLimit(intensity());
		const reducedMotion = context.reducedMotion() === true;

		for (let i = 0; i < constellationMarks.length; i++) {
			const { character, row, column, seed: markSeed, density } = constellationMarks[i]!;
			if (!isBackgroundMarkVisible(density, densityLimit)) break;

			let opacity = 1;
			if (character === "*" && !reducedMotion) {
				const seed = animationSeed + markSeed;
				const interval = 0.7 + randomAt(seed) * 3.3;
				const phase = (frame.elapsed / interval + randomAt(seed + 1)) % 1;
				opacity = phase < 0.5 ? 0.25 : 1;
			}

			pen.globalAlpha = opacity;
			pen.fillText(character, left + column * cellWidth, top + row * frame.fontSize);
		}
		pen.globalAlpha = 1;
	});
	},
});

const AsciiBackdrop: Component<Props> = (props) => {
	const contextTheme = useContext(BackgroundThemeContext);
	const intensity = useContext(BackgroundIntensityContext);
	const theme = () => props.theme ?? contextTheme();
	const animationSeed = Math.floor(Math.random() * 1_000_000);
	let engineElement: HTMLDivElement | undefined;

	createEffect(() => {
		const activeTheme = theme();
		if ((activeTheme !== "matrix" && activeTheme !== "constellation") || !engineElement) return;

		let disposed = false;
		let handle: BackgroundHandle | undefined;
		const stopVisibility = onPageVisibilityChange(hidden => {
			if (!handle) return;
			if (hidden) handle.pause();
			else handle.play();
		});
		void import("asciify-engine/kit").then(({ background, mountCanvas }) => {
			if (disposed || !engineElement) return;

			const mountedHandle = background(engineElement, {
				preset: activeTheme === "matrix"
					? createMatrixPreset(mountCanvas, intensity)
					: createConstellationPreset(mountCanvas, intensity, animationSeed),
				cursor: false,
				ink: getComputedStyle(engineElement).color,
				speed: 1,
				cellSize: activeTheme === "matrix" ? 12 : CONSTELLATION_CELL_SIZE,
				opacity: props.placement === "modal" ? 0.56 : 1,
				globalLook: false,
				lazy: false,
			});
			handle = mountedHandle;
			if (disposed) {
				mountedHandle.destroy();
				return;
			}
			if (isPageHidden()) mountedHandle.pause();
		}).catch((error) => {
			if (!disposed) console.error("Failed to initialize the Asciify Engine background.", error);
		});
		onCleanup(() => {
			disposed = true;
			stopVisibility();
			handle?.destroy();
		});
	});

	return (
		<Show when={theme() !== "default"}>
			<div
				class={cx(styles.root, props.placement === "modal" && styles.modalLayer)}
				data-theme={theme()}
				aria-hidden="true"
			>
				<div class={styles.engineSurface} ref={engineElement} />
			</div>
		</Show>
	);
};

export default AsciiBackdrop;
