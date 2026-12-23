import { createSignal, For, onCleanup, Show, type Component } from "solid-js";
import { Portal } from "solid-js/web";
import { cx } from "@/shared/lib/classes";
import { styles } from "./style.css.ts";

type Props = {
	value: number;
	options: readonly number[];
	label: string;
	disabled?: boolean;
	triggerClass?: string;
	onChange: (size: number) => void;
};

const POPOVER_WIDTH = 132;
const OPTION_HEIGHT = 28;
const GRID_GAP = 4;
const POPOVER_PADDING = 6;
const COLUMNS = 3;

const FontSizeMenu: Component<Props> = (props) => {
	const [open, setOpen] = createSignal(false);
	const [position, setPosition] = createSignal({ left: 0, top: 0 });
	let trigger: HTMLButtonElement | undefined;
	let popover: HTMLDivElement | undefined;

	const sizes = () => {
		const values = [...props.options];
		if (!values.includes(props.value)) values.push(props.value);
		return values.sort((a, b) => a - b);
	};

	const popoverHeight = () => {
		const rows = Math.ceil(sizes().length / COLUMNS);
		return POPOVER_PADDING * 2 + rows * OPTION_HEIGHT + Math.max(0, rows - 1) * GRID_GAP;
	};

	const updatePosition = () => {
		if (!trigger) return;
		const rect = trigger.getBoundingClientRect();
		const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - 8));
		const top = Math.max(8, rect.top - popoverHeight() - 6);
		setPosition({ left, top });
	};

	const toggle = () => {
		if (props.disabled) return;
		if (open()) {
			setOpen(false);
			return;
		}
		updatePosition();
		setOpen(true);
	};

	const close = () => setOpen(false);

	onCleanup(() => setOpen(false));

	// The menu closes on outside pointer interaction, Escape, resize, or focus loss.
	const handleOutsidePointer = (event: PointerEvent) => {
		if (!open()) return;
		const target = event.target as Node | null;
		if (target && (trigger?.contains(target) || popover?.contains(target))) return;
		close();
	};
	const handleKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !open()) return;
		event.preventDefault();
		event.stopPropagation();
		close();
	};
	const handleResize = () => {
		if (open()) updatePosition();
	};

	if (typeof document !== "undefined") {
		document.addEventListener("pointerdown", handleOutsidePointer, true);
		document.addEventListener("keydown", handleKeyDown, true);
		window.addEventListener("resize", handleResize);
		window.addEventListener("blur", close);
		onCleanup(() => {
			document.removeEventListener("pointerdown", handleOutsidePointer, true);
			document.removeEventListener("keydown", handleKeyDown, true);
			window.removeEventListener("resize", handleResize);
			window.removeEventListener("blur", close);
		});
	}

	const selectSize = (size: number) => {
		props.onChange(size);
		close();
	};

	return (
		<>
			<button
				ref={trigger}
				type="button"
				class={props.triggerClass ?? styles.fontSizeTrigger}
				aria-label={props.label}
				aria-haspopup="listbox"
				aria-expanded={open()}
				title={`${props.label}: ${props.value}px`}
				disabled={props.disabled}
				onMouseDown={(event) => event.preventDefault()}
				onClick={toggle}
			>
				<span>{props.value}</span>
				<svg
					aria-hidden="true"
					class={cx(styles.fontSizeChevron, open() && styles.fontSizeChevronOpen)}
					width="10"
					height="10"
					viewBox="0 0 10 10"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M2 3.5 5 6.5 8 3.5" />
				</svg>
			</button>
			<Show when={open()}>
				<Portal mount={document.body}>
					<div
						ref={popover}
						class={styles.fontSizePopover}
						role="listbox"
						aria-label={props.label}
						data-omega-text-format=""
						style={{ left: `${position().left}px`, top: `${position().top}px` }}
					>
						<div class={styles.fontSizeGrid}>
							<For each={sizes()}>
								{(size) => (
									<button
										type="button"
										role="option"
										class={styles.fontSizeOption}
										aria-label={`${size}px`}
										aria-selected={size === props.value}
										title={`${size}px`}
										onMouseDown={(event) => event.preventDefault()}
										onClick={() => selectSize(size)}
									>
										{size}
									</button>
								)}
							</For>
						</div>
					</div>
				</Portal>
			</Show>
		</>
	);
};

export default FontSizeMenu;
