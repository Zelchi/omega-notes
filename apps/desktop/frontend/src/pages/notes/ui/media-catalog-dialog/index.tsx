import Button from "@/shared/ui/button";
import Input from "@/shared/ui/input";
import Tooltip from "@/shared/ui/tooltip";
import Icon from "@/shared/ui/icon";
import DeleteConfirmationDialog from "@/shared/ui/delete-confirmation-dialog";
import { registerExitSnapshot } from "@/shared/ui/exit-snapshot";
import { createBackdropDismiss } from "@/shared/ui/backdrop-dismiss";
import { For, Show, type Component } from "solid-js";
import { Portal } from "solid-js/web";
import { registerVisibilityAnimation } from "@/shared/ui/visibility-animation";
import AsciiBackdrop from "@/shared/ui/ascii-backdrop";
import type { MediaCatalogViewProps } from "./controller";
import { clipboardImageFiles } from "../../model/media-import";
import { styles } from "./style.css.ts";

const MediaCatalogDialog: Component<MediaCatalogViewProps> = (props) => {
	const backdropDismiss = createBackdropDismiss(() => props.catalog.close());
	const handlePaste = (event: ClipboardEvent): void => {
		if (props.exiting) return;
		const files = clipboardImageFiles(event.clipboardData);
		if (!files.length) return;
		event.preventDefault();
		event.stopPropagation();
		props.onPasteImages(files);
		props.catalog.close();
	};
	let mediaGrid: HTMLDivElement | undefined;
	let dialogElement: HTMLElement | undefined;

	return (
		<Portal mount={document.querySelector("[data-omega-app-shell]") ?? document.body}><>
		<div
			class={styles.backdrop}
			inert={props.exiting} aria-hidden={props.exiting || undefined}
			ref={(element) => {
				registerExitSnapshot(element, { kind: "dialog", key: "media-catalog-dialog", enabled: () => props.open });
				registerVisibilityAnimation(element, () => props.exiting, "fade");
			}}
			{...backdropDismiss}
		>
			<section
				ref={(element) => { dialogElement = element; registerVisibilityAnimation(element, () => props.exiting, "dialog"); }}
				class={styles.dialog}
				role="dialog"
				aria-modal="true"
				aria-labelledby="media-catalog-title"
				onPointerDown={(event) => {
					if (!(event.target instanceof Element) || !event.target.closest("[data-media-context-menu]")) {
						props.catalog.closeContextMenu();
					}
				}}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						event.stopPropagation();
						props.catalog.close();
					}
				}}
				onPaste={handlePaste}
			>
				<AsciiBackdrop placement="modal" />
				<header class={styles.header}>
					<h2 class={styles.title} id="media-catalog-title">
						{props.t("mediaCatalog")}
					</h2>
					<div class={styles.actions}>
						<Button
							class={styles.action}
							type="button"
							aria-label={props.t("importMedia")}
							onClick={props.catalog.openFilePicker}
						>
							<svg
								aria-hidden="true"
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.7"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M12 15V3m-5 5 5-5 5 5" />
								<path d="M4 14v6h16v-6" />
							</svg>
						</Button>
						<Button
							class={styles.action}
							type="button"
							aria-label={props.t("close")}
							onClick={props.catalog.close}
						>
							×
						</Button>
					</div>
				</header>
				<Input
					ref={props.catalog.setFileInput}
					type="file"
					accept=".png,.jpg,.jpeg,.gif,.webp,.bmp,.avif,.aac,.flac,.m4a,.mp3,.oga,.ogg,.opus,.wav,.mp4,.ogv,.webm"
					multiple
					style={{ display: "none" }}
					onChange={props.catalog.importFiles}
				/>
				<Input
					class={styles.search}
					value={props.catalog.query()}
					onInput={(event) => props.catalog.setQuery(event.currentTarget.value)}
					placeholder={props.t("searchMedia")}
					aria-label={props.t("searchMedia")}
					autofocus
				/>
				<Show when={props.catalog.loadingCatalog()}>
					<p class={styles.catalogStatus} role="status">{props.t("mediaCatalogLoading")}</p>
				</Show>
				<Show when={props.catalog.loadError()}>
					<div class={styles.loadError} role="alert">
						<span>{props.t("mediaCatalogLoadFailed")}</span>
						<Button class={styles.action} type="button" disabled={props.catalog.loadingCatalog()} onClick={props.catalog.retryLoad}>
							{props.t("retry")}
						</Button>
					</div>
				</Show>
				<div class={styles.grid} ref={(element) => { mediaGrid = element; }}>
					<For each={props.catalog.filtered()}>
						{(media) => (
							<Button
								class={styles.item}
								type="button"
								disabled={props.catalog.deletingMedia()}
								aria-label={`${props.t(media.source.type === "audio" ? "audioMedia" : media.source.type === "video" ? "videoMedia" : "imageMedia")}: ${media.noteTitles.join(", ")}`}
								onClick={() => props.catalog.selectMedia(media)}
								onContextMenu={(event) => props.catalog.openContextMenu(media, event, dialogElement?.getBoundingClientRect())}
							>
								<Show
									when={media.source.type === "image" || (media.source.type === "video" && !!props.catalog.sources()[media.id])}
									fallback={
										<div class={styles.mediaIcon} aria-hidden="true">
											<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
												<Show when={media.source.type === "audio"} fallback={<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3V9Z" /></>}>
													<path d="M11 5 6 9H3v6h3l5 4V5Z" />
													<path d="M15.5 8.5a5 5 0 0 1 0 7m2.5-9.5a8 8 0 0 1 0 12" />
												</Show>
											</svg>
										</div>
									}
								>
									<img
										class={styles.thumb}
										src={props.catalog.sources()[media.id] ?? ("dataUrl" in media.source ? media.source.dataUrl : "")}
										alt=""
									/>
								</Show>
							</Button>
						)}
					</For>
				</div>
				<Show when={props.catalog.contextMenu()}>{(menu) => (
					<div
						class={styles.contextMenu}
						data-media-context-menu
						style={{ left: `${menu().x}px`, top: `${menu().y}px` }}
						onPointerDown={(event) => event.stopPropagation()}
						onContextMenu={(event) => event.preventDefault()}
					>
						<Button
							class={styles.menuButton}
							type="button"
							disabled={props.catalog.deletingMedia()}
							onClick={() => props.catalog.requestMediaDeletion({ mediaType: menu().mediaType, mediaId: menu().mediaId })}
						>
							<Icon name="delete" size={15} />{props.t("deleteMedia")}
						</Button>
					</div>
				)}</Show>
				<Tooltip root={() => mediaGrid} enabled={!props.exiting} />
			</section>
		</div>
		<DeleteConfirmationDialog
			open={Boolean(props.catalog.confirmationMedia())}
			pending={props.catalog.deletingMedia()}
			error={props.catalog.deleteError()}
			title={props.t("deleteMedia")}
			message={props.t("deleteMediaConfirmation")}
			errorMessage={props.t("deleteMediaFailed")}
			t={props.t}
			onClose={props.catalog.cancelMediaDeletion}
			onCancel={props.catalog.cancelMediaDeletion}
			onConfirm={props.catalog.confirmMediaDeletion}
		/>
		</></Portal>
	);
};

export default MediaCatalogDialog;
