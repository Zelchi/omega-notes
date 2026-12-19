import Input from "@/shared/ui/input";
import { NOTE_TITLE_MAX_LENGTH, type NoteKind } from "@/entities/note";
import Button from "@/shared/ui/button";
import { createEffect, createMemo, createUniqueId, onCleanup, Show, type Component } from "solid-js";
import ModalError from "@/shared/ui/modal-error";
import { createBackdropDismiss } from "@/shared/ui/backdrop-dismiss";
import { createPresence } from "@/shared/lib/presence";
import { registerVisibilityAnimation } from "@/shared/ui/visibility-animation";
import type { TranslationKey } from "@/shared/lib/i18n";
import { cx } from "@/shared/lib/classes";
import AsciiBackdrop from "@/shared/ui/ascii-backdrop";
import { styles } from "./style.css.ts";

type Props = {
	open: boolean;
	mode: "create" | "rename" | undefined;
	kind?: NoteKind;
	title: string;
	error?: string;
	saving: boolean;
	t: (key: TranslationKey) => string;
	onKindChange?: (kind: NoteKind) => void;
	onTitleChange: (value: string) => void;
	onClose: () => void;
	onCancel: () => void;
	onSubmit: (event: SubmitEvent) => void | Promise<void>;
};

const NoteNameDialog: Component<Props> = (props) => {
	const backdropDismiss = createBackdropDismiss(() => props.onClose());
	let titleInput: HTMLInputElement | undefined;
	const errorId = createUniqueId();
	const presence = createPresence(() => props.open, 210);
	const displayed = createMemo<Pick<Props, "mode" | "kind" | "title" | "error" | "saving">>((previous) =>
		props.mode ? { mode: props.mode, kind: props.kind, title: props.title, error: props.error, saving: props.saving }
			: previous ?? { mode: undefined, kind: "note", title: "", error: undefined, saving: false },
	);

	createEffect(() => {
		if (!props.open || !props.mode) return;

		const frame = requestAnimationFrame(() => titleInput?.focus());
		onCleanup(() => cancelAnimationFrame(frame));
	});

	return (
		<Show when={presence.present()}>
			<div
				ref={(element) => registerVisibilityAnimation(element, presence.exiting, "fade")}
				class={styles.backdrop}
				inert={presence.exiting()}
				aria-hidden={presence.exiting() || undefined}
				{...backdropDismiss}
			>
				<form
					ref={(element) => registerVisibilityAnimation(element, presence.exiting, "dialog")}
					class={styles.dialog}
					role="dialog"
					aria-modal="true"
					aria-labelledby="note-name-heading"
					onSubmit={(event) => void props.onSubmit(event)}
				>
					<AsciiBackdrop placement="modal" />
					<ModalError id={errorId} message={displayed().error} />
					<h2 class={styles.title} id="note-name-heading">
						{props.t(displayed().mode === "create" ? "newNote" : "renameNote")}
					</h2>
					<Input
						ref={(element) => (titleInput = element)}
						class={styles.input}
						value={displayed().title}
						maxLength={NOTE_TITLE_MAX_LENGTH}
						onInput={(event) => props.onTitleChange(event.currentTarget.value)}
						placeholder={props.t("noteName")}
						aria-label={props.t("noteName")}
						aria-invalid={Boolean(displayed().error) || undefined}
						aria-describedby={displayed().error ? errorId : undefined}
						disabled={displayed().saving}
					/>
					<Show when={displayed().mode === "create"}>
						<div class={styles.kindRow}>
							<div class={styles.kindOptions} role="radiogroup" aria-label={props.t("noteKindLabel")}>
								<Button
									class={cx(styles.kindOption, displayed().kind === "note" && styles.kindOptionActive)}
									type="button"
									role="radio"
									aria-checked={displayed().kind === "note"}
									disabled={displayed().saving}
									onClick={() => props.onKindChange?.("note")}
								>
									{props.t("noteKindNote")}
								</Button>
								<Button
									class={cx(styles.kindOption, displayed().kind === "canvas" && styles.kindOptionActive)}
									type="button"
									role="radio"
									aria-checked={displayed().kind === "canvas"}
									disabled={displayed().saving}
									onClick={() => props.onKindChange?.("canvas")}
								>
									{props.t("noteKindCanvas")}
								</Button>
							</div>
						</div>
					</Show>
					<div class={styles.actions}>
						<Button
							class={cx(styles.action, styles.cancel)}
							type="button"
							onClick={props.onCancel}
							disabled={displayed().saving}
						>
							{props.t("cancel")}
						</Button>
						<Button
							class={cx(styles.action, styles.confirm)}
							type="submit"
							disabled={!displayed().title.trim() || displayed().saving}
						>
							{props.t(displayed().mode === "create" ? "create" : "save")}
						</Button>
					</div>
				</form>
			</div>
		</Show>
	);
};

export default NoteNameDialog;
