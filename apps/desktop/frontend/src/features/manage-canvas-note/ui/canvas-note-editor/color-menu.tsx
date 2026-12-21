import { createSignal, For, onCleanup, onMount, Show, type Component } from "solid-js";
import { Portal } from "solid-js/web";
import { styles } from "./style.css.ts";

type Props = {
	value: string;
	colors: readonly string[];
	label: string;
	customLabel: string;
	transparentLabel?: string;
	disabled?: boolean;
	triggerClass?: string;
	onChange: (color: string) => void;
};

const POPOVER_WIDTH = 184;
const POPOVER_HEIGHT = 131;

const fallbackHex = (value: string): string => {
	if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
	if (/^#[0-9a-fA-F]{3}$/.test(value)) {
		return `#${value.slice(1).split("").map((char) => char + char).join("")}`;
	}
	return "#f0f0f1";
};

const ColorMenu: Component<Props> = (props) => {
	const [open, setOpen] = createSignal(false);
	const [position, setPosition] = createSignal({ left: 0, top: 0 });
	let trigger: HTMLButtonElement | undefined;
	let popover: HTMLDivElement | undefined;

	const updatePosition = () => {
		if (!trigger) return;
		const rect = trigger.getBoundingClientRect();
		const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - 8));
		const below = rect.bottom + 6;
		const top = below + POPOVER_HEIGHT > window.innerHeight - 8 && rect.top - POPOVER_HEIGHT - 6 >= 8
			? rect.top - POPOVER_HEIGHT - 6
			: Math.min(below, window.innerHeight - POPOVER_HEIGHT - 8);
		setPosition({ left, top: Math.max(8, top) });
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

	onMount(() => {
		const handlePointerDown = (event: PointerEvent) => {
			if (!open()) return;
			const target = event.target as Node | null;
			if (target && (trigger?.contains(target) || popover?.contains(target))) return;
			close();
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape" && open()) {
				event.stopPropagation();
				close();
			}
		};
		const handleResize = () => { if (open()) updatePosition(); };
		document.addEventListener("pointerdown", handlePointerDown, true);
		document.addEventListener("keydown", handleKeyDown, true);
		window.addEventListener("resize", handleResize);
		onCleanup(() => {
			document.removeEventListener("pointerdown", handlePointerDown, true);
			document.removeEventListener("keydown", handleKeyDown, true);
			window.removeEventListener("resize", handleResize);
		});
	});

	const selectColor = (color: string) => {
		props.onChange(color);
		setOpen(false);
	};

	const isTransparent = () => props.value === "transparent";

	return (
		<>
			<button
				ref={trigger}
				type="button"
				class={props.triggerClass ?? styles.colorTrigger}
				aria-label={props.label}
				aria-expanded={open()}
				aria-haspopup="dialog"
				title={props.label}
				disabled={props.disabled}
				onClick={toggle}
			>
				<span
					class={isTransparent() ? styles.colorSwatchTransparent : styles.colorSwatch}
					style={isTransparent() ? undefined : { "background-color": props.value }}
				/>
			</button>
			<Show when={open()}>
				<Portal mount={document.body}>
					<div
						ref={popover}
						class={styles.colorPopover}
						role="dialog"
						aria-label={props.label}
						style={{ left: `${position().left}px`, top: `${position().top}px` }}
					>
						<div class={styles.colorGrid}>
							<For each={props.colors}>
								{(color) => (
									<button
										type="button"
										class={color === "transparent" ? styles.colorOptionTransparent : styles.colorOption}
										style={color === "transparent" ? undefined : { "background-color": color }}
										aria-label={color === "transparent" ? (props.transparentLabel ?? color) : color}
										aria-pressed={props.value === color}
										title={color === "transparent" ? (props.transparentLabel ?? color) : color}
										onClick={() => selectColor(color)}
									/>
								)}
							</For>
						</div>
						<label class={styles.colorCustomRow}>
							<span>{props.customLabel}</span>
							<input
								type="color"
								class={styles.colorCustomInput}
								value={fallbackHex(props.value)}
								aria-label={props.customLabel}
								onChange={(event) => selectColor(event.currentTarget.value)}
							/>
						</label>
					</div>
				</Portal>
			</Show>
		</>
	);
};

export default ColorMenu;
