import Input from "@/shared/ui/input";
import { NOTE_TITLE_MAX_LENGTH, type CanvasNoteDocument, type NoteTextDocument } from "@/entities/note";
import { cx } from "@/shared/lib/classes";
import { lazy, Show, Suspense, type Component } from "solid-js";
import NoteCanvasEditor from "../note-canvas-editor";
import { useNoteEditorController, type NoteEditorProps } from "./controller";
import { styles } from "./style.css.ts";

const CanvasNoteEditor = lazy(() => import("@/features/manage-canvas-note/ui/canvas-note-editor"));

const NoteEditor: Component<NoteEditorProps> = (props) => {
	const editor = useNoteEditorController(props);
	const isCanvas = () => props.note.document.format === "omega-canvas";

	return (
		<section class={cx(styles.root, isCanvas() && styles.canvasRoot)}>
			<div
				ref={editor.setHeadingElement}
				class={cx(styles.heading, isCanvas() && styles.canvasHeading)}
				style={{ "--note-title-fit-size": `${editor.titleFontSize()}px` }}
			>
				<span ref={editor.setMeasureElement} class={cx(styles.titleMeasure, isCanvas() && styles.canvasTitleMeasure)} aria-hidden="true">
					{editor.visibleTitle() || " "}
				</span>
				<Show
					when={props.mode === "edit"}
					fallback={
						<h1 class={cx(styles.titleDisplay, isCanvas() && styles.canvasTitle)} tabIndex={0} onKeyDown={editor.onDisplayTitleKeyDown}>
							{editor.displayTitle()}
						</h1>
					}
				>
					<Input
						class={cx(styles.title, isCanvas() && styles.canvasTitle)}
						value={editor.titleDraft()}
						maxLength={NOTE_TITLE_MAX_LENGTH}
						disabled={editor.positioningElement() || editor.savingTitle()}
						onInput={(event) => editor.onTitleInput(event.currentTarget.value)}
						onBlur={() => void editor.onTitleBlur()}
						onKeyDown={editor.onEditTitleKeyDown}
						aria-label={props.t("noteTitle")}
					/>
				</Show>
				<Show when={editor.visibleTitleError()}>
					<span class={cx(styles.titleError, isCanvas() && styles.canvasTitleError)} role="alert">
						{editor.visibleTitleError()}
					</span>
				</Show>
			</div>
			<Show
				when={isCanvas()}
				fallback={
					<NoteCanvasEditor
						vaultId={props.vaultId}
						noteId={props.note.id}
						noteTitle={props.note.title}
						document={props.note.document as NoteTextDocument}
						notes={props.notes}
						referenceTitles={props.referenceTitles}
						mode={props.mode}
						t={props.t}
						onChange={props.onDocumentChange}
						onDeleteMedia={props.onDeleteMedia}
						onDelete={props.onDelete}
						deleteDisabled={props.deleteDisabled}
						onOpenNote={props.onOpenNote}
						onOpenMissingNote={props.onOpenMissingNote}
						onPositioningChange={editor.setPositioningElement}
					/>
				}
			>
				<Show when={props.note.id} keyed>
					{(_noteId) => (
						<Suspense fallback={null}>
							<CanvasNoteEditor
								vaultId={props.vaultId}
								noteId={props.note.id}
								noteTitle={props.note.title}
								document={props.note.document as CanvasNoteDocument}
								notes={props.notes}
								mode={props.mode}
								t={props.t}
								onChange={props.onDocumentChange}
								onDeleteMedia={props.onDeleteMedia}
							/>
						</Suspense>
					)}
				</Show>
			</Show>
		</section>
	);
};

export default NoteEditor;
