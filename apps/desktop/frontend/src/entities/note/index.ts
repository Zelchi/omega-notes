export { useNotes } from "./model/notes-library";
export type { NotesLibrary } from "./model/notes-library";
export { deleteNoteMediaEverywhere, listNoteMedia } from "./api/notes.repository";
export type { NoteLinkPatch } from "./model/note-link-patch";
export { parseNoteTextLinks, type NoteTextLink } from "./model/text-links";
export { createNoteReferenceNormalizer } from "./model/reference-normalizer";
export { createEditableNoteReferences } from "./model/editable-note-references";
export { paragraphStarts, paragraphIndexAt, remapParagraphAlignments } from "./model/text-alignment";

export type { NoteKind, NoteLoadIssue, NoteMediaCatalogItem, NoteMediaSource, NoteMediaType, NoteSummary, StudyNote } from "./model/note";
export { summarizeNote } from "./model/note-summary";
export {
	createAudioElement,
	createImageElement,
	createVideoElement,
	documentMediaSources,
	documentText,
	documentTextElements,
	DEFAULT_AUDIO_VOLUME,
	isCanvasDocument,
	MIN_AUDIO_WIDTH,
	noteMediaSource,
	updateDocumentTextElements,
} from "./model/note-document";
export type {
	NoteDocument,
	NoteTextDocument,
	NoteElement,
	NoteAudioElement,
	NoteImageElement,
	NoteMediaElement,
	NotePositionedElement,
	NoteTextElement,
	NoteTextAlignment,
	NoteVideoElement,
} from "./model/note-document";
export {
	CANVAS_DEFAULT_BACKGROUND,
	CANVAS_ELEMENT_TYPES,
	CANVAS_FILL_STYLES,
	CANVAS_MAX_ELEMENTS,
	CANVAS_MAX_POINTS,
	CANVAS_MAX_TEXT_LENGTH,
	CANVAS_STROKE_STYLES,
	canvasElementMediaSource,
	cloneCanvasElements,
	cloneCanvasNoteDocument,
	computeCanvasPointsBounds,
	createEmptyCanvasDocument,
	decodeCanvasNoteDocument,
	removeCanvasMediaReference,
} from "./model/canvas-document";
export type {
	CanvasArrowBinding,
	CanvasElement,
	CanvasElementType,
	CanvasFillStyle,
	CanvasNoteDocument,
	CanvasPoint,
	CanvasStrokeStyle,
	CanvasTextAlign,
} from "./model/canvas-document";
export {
	createNoteTitleIndex,
	createNoteDisplayTitleIndex,
	displayNoteTitle,
	NOTE_TITLE_MAX_LENGTH,
	normalizeNoteTitle,
	resolveNoteReference,
} from "./model/note-titles";

export { canCreateNoteReference, bindNoteReferences } from "./model/note-links";
