import { createEffect, createSignal, onCleanup, Show, type Component } from "solid-js";
import { Portal } from "solid-js/web";
import AsciiBackdrop from "@/shared/ui/ascii-backdrop";
import Button from "@/shared/ui/button";
import Icon from "@/shared/ui/icon";
import { createBackdropDismiss } from "@/shared/ui/backdrop-dismiss";
import type { TranslationKey } from "@/shared/lib/i18n";
import { createPresence } from "@/shared/lib/presence";
import { registerVisibilityAnimation } from "@/shared/ui/visibility-animation";
import { styles } from "./style.css.ts";

type Props = {
	open: boolean;
	busy: boolean;
	vaultAvailable: boolean;
	noteKind: "text" | "canvas" | undefined;
	t: (key: TranslationKey) => string;
	onClose: () => void;
	onExport: (format: "md" | "omega") => void;
	onImport: () => void;
	onImportFile: (file: File) => void;
};

const isMarkdownFile = (file: File): boolean => /\.(md|markdown)$/i.test(file.name);
const isOmegaFile = (file: File): boolean => /\.omega$/i.test(file.name);

const TransformPanel: Component<Props> = (props) => {
	const presence = createPresence(() => props.open, 210);
	const [dropActive, setDropActive] = createSignal(false);
	const [exportChoiceOpen, setExportChoiceOpen] = createSignal(false);
	let firstFormatButton: HTMLButtonElement | undefined;
	const exportBackdrop = createBackdropDismiss(() => setExportChoiceOpen(false));
	const isSupportedFile = (file: File): boolean =>
		props.noteKind === "canvas" ? isOmegaFile(file) : isOmegaFile(file) || isMarkdownFile(file);
	const handleDragOver = (event: DragEvent) => {
		if (!event.dataTransfer?.types.includes("Files")) return;
		event.preventDefault();
		const canDrop = props.vaultAvailable && !props.busy;
		event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
		if (canDrop) setDropActive(true);
	};
	const handleDragLeave = (event: DragEvent) => {
		if (event.currentTarget instanceof Node && event.currentTarget.contains(event.relatedTarget as Node | null)) return;
		setDropActive(false);
	};
	const handleDrop = (event: DragEvent) => {
		event.preventDefault();
		setDropActive(false);
		if (!props.vaultAvailable || props.busy) return;
		const files = Array.from(event.dataTransfer?.files ?? []);
		if (files.length !== 1) return;
		const file = files[0]!;
		if (!isSupportedFile(file)) return;
		props.onImportFile(file);
	};
	const requestExport = () => {
		if (!props.vaultAvailable || props.busy || !props.noteKind) return;
		if (props.noteKind === "canvas") {
			props.onExport("omega");
			return;
		}
		setExportChoiceOpen(true);
	};
	const chooseFormat = (format: "md" | "omega") => {
		setExportChoiceOpen(false);
		props.onExport(format);
	};

	createEffect(() => {
		if (!props.open || !props.noteKind) setExportChoiceOpen(false);
	});
	createEffect(() => {
		if (!exportChoiceOpen()) return;
		queueMicrotask(() => firstFormatButton?.focus({ preventScroll: true }));
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			setExportChoiceOpen(false);
		};
		window.addEventListener("keydown", handleKeyDown, true);
		onCleanup(() => window.removeEventListener("keydown", handleKeyDown, true));
	});

	return (
		<>
			<Show when={presence.present()}>
				<aside id="transform-panel" class={styles.panel} classList={{ [styles.dropActive]: dropActive() }} aria-labelledby="transform-heading"
					inert={presence.exiting()} aria-hidden={presence.exiting() ? "true" : undefined}
					ref={(element) => registerVisibilityAnimation(element, presence.exiting, "panel-left")}
					onDragOver={handleDragOver}
					onDragLeave={handleDragLeave}
					onDrop={handleDrop}
					onKeyDown={(event) => {
						if (event.key !== "Escape") return;
						event.preventDefault();
						event.stopPropagation();
						props.onClose();
					}}>
					<AsciiBackdrop placement="modal" />
					<div class={styles.body}>
						<header class={styles.header}>
							<h2 id="transform-heading" class={styles.title}>{props.t("transformTitle")}</h2>
							<Button class={styles.closeButton} type="button" aria-label={props.t("close")} onClick={props.onClose}>
								<Icon name="close" size={15} />
							</Button>
						</header>
						<div class={styles.content}>
							<div class={styles.actions}>
								<Button class={styles.actionButton} type="button"
									disabled={!props.vaultAvailable || props.busy} onClick={props.onImport}>
									<Icon name="upload" size={15} />
									{props.t("transformImport")}
								</Button>
								<Button class={styles.actionButton} type="button"
									disabled={!props.vaultAvailable || props.busy || !props.noteKind} onClick={requestExport}>
									<Icon name="download" size={15} />
									{props.t("transformExport")}
								</Button>
							</div>
						</div>
					</div>
				</aside>
			</Show>
			<Show when={exportChoiceOpen()}>
				<Portal mount={document.querySelector("[data-omega-app-shell]") ?? document.body}>
					<div class={styles.modalBackdrop} {...exportBackdrop}>
						<section class={styles.modal} role="dialog" aria-modal="true" aria-labelledby="transform-export-heading">
							<h2 id="transform-export-heading" class={styles.modalTitle}>{props.t("transformExportTitle")}</h2>
							<p class={styles.modalText}>{props.t("transformExportChoose")}</p>
							<div class={styles.formatOptions}>
								<button ref={firstFormatButton} class={styles.formatOption} type="button" onClick={() => chooseFormat("omega")}>
									<span class={styles.formatName}>.omega</span>
									<span class={styles.formatDescription}>{props.t("transformExportOmegaDescription")}</span>
								</button>
								<button class={styles.formatOption} type="button" onClick={() => chooseFormat("md")}>
									<span class={styles.formatName}>.md</span>
									<span class={styles.formatDescription}>{props.t("transformExportMarkdownDescription")}</span>
								</button>
							</div>
							<div class={styles.modalActions}>
								<Button class={styles.actionButton} type="button" onClick={() => setExportChoiceOpen(false)}>
									{props.t("cancel")}
								</Button>
							</div>
						</section>
					</div>
				</Portal>
			</Show>
		</>
	);
};

export default TransformPanel;
