import { createSignal, Show, type Component } from "solid-js";
import AsciiBackdrop from "@/shared/ui/ascii-backdrop";
import Button from "@/shared/ui/button";
import Icon from "@/shared/ui/icon";
import type { TranslationKey } from "@/shared/lib/i18n";
import { createPresence } from "@/shared/lib/presence";
import { registerVisibilityAnimation } from "@/shared/ui/visibility-animation";
import { styles } from "./style.css.ts";

type Props = {
	open: boolean;
	busy: boolean;
	vaultAvailable: boolean;
	canExport: boolean;
	t: (key: TranslationKey) => string;
	onClose: () => void;
	onExport: () => void;
	onImport: () => void;
	onImportFile: (file: File) => void;
};

const isMarkdownFile = (file: File): boolean => /\.(md|markdown)$/i.test(file.name);

const TransformPanel: Component<Props> = (props) => {
	const presence = createPresence(() => props.open, 210);
	const [dropActive, setDropActive] = createSignal(false);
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
		if (!isMarkdownFile(file)) return;
		props.onImportFile(file);
	};
	return (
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
								disabled={!props.vaultAvailable || props.busy || !props.canExport} onClick={props.onExport}>
								<Icon name="download" size={15} />
								{props.t("transformExport")}
							</Button>
						</div>
					</div>
				</div>
			</aside>
		</Show>
	);
};

export default TransformPanel;
