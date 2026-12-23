use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum NoteKind {
    Note,
    Canvas,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OmegaNoteFile {
    pub(crate) format: String,
    pub(crate) version: u8,
    pub(crate) id: String,
    pub(crate) title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) kind: Option<NoteKind>,
    pub(crate) document: NoteDocument,
}

impl NoteDocument {
    #[cfg(test)]
    pub(crate) fn text_elements_mut(&mut self) -> Option<&mut Vec<NoteElement>> {
        match self {
            NoteDocument::Text { elements, .. } => Some(elements),
            NoteDocument::Canvas { .. } => None,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "format")]
pub(crate) enum NoteDocument {
    #[serde(rename = "omega-document")]
    Text {
        version: u8,
        page: PageSize,
        elements: Vec<NoteElement>,
    },
    #[serde(rename = "omega-canvas")]
    Canvas {
        #[serde(default = "default_canvas_version")]
        version: u8,
        #[serde(default = "default_canvas_background")]
        background: String,
        #[serde(default = "default_canvas_grid")]
        grid: bool,
        #[serde(default)]
        elements: Vec<CanvasElement>,
    },
}

fn default_canvas_version() -> u8 {
    1
}

fn default_canvas_background() -> String {
    "#18181a".into()
}

fn default_canvas_grid() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PageSize {
    pub(crate) width: f64,
    pub(crate) height: f64,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum TextAlignment {
    Left,
    Center,
    Justify,
    Right,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(crate) enum NoteElement {
    Text {
        id: String,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        text: String,
        alignment: TextAlignment,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        paragraph_alignments: Vec<TextAlignment>,
    },
    Image {
        id: String,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        image_id: String,
    },
    Audio {
        id: String,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        audio_id: String,
        extension: String,
        volume: f64,
    },
    Video {
        id: String,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        video_id: String,
        extension: String,
    },
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum CanvasElementType {
    Freedraw,
    Rectangle,
    Ellipse,
    Diamond,
    Line,
    Arrow,
    Text,
    Image,
    Audio,
    Video,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum CanvasStrokeStyle {
    #[default]
    Solid,
    Dashed,
    Dotted,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum CanvasFillStyle {
    #[default]
    Hachure,
    Solid,
    CrossHatch,
    Dots,
}

fn default_canvas_stroke() -> String {
    "#f0f0f1".into()
}

fn default_canvas_fill() -> String {
    "transparent".into()
}

fn default_stroke_width() -> f64 {
    2.0
}

fn default_roughness() -> f64 {
    1.4
}

fn default_opacity() -> u8 {
    100
}

fn default_seed() -> u32 {
    1
}

fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CanvasArrowBinding {
    pub(crate) element_id: String,
    pub(crate) anchor: [f64; 2],
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CanvasElement {
    pub(crate) id: String,
    #[serde(rename = "type")]
    pub(crate) element_type: CanvasElementType,
    pub(crate) x: f64,
    pub(crate) y: f64,
    #[serde(default)]
    pub(crate) width: f64,
    #[serde(default)]
    pub(crate) height: f64,
    #[serde(default)]
    pub(crate) rotation: f64,
    #[serde(default = "default_canvas_stroke")]
    pub(crate) stroke: String,
    #[serde(default = "default_canvas_fill")]
    pub(crate) fill: String,
    #[serde(default = "default_stroke_width")]
    pub(crate) stroke_width: f64,
    #[serde(default)]
    pub(crate) stroke_style: CanvasStrokeStyle,
    #[serde(default)]
    pub(crate) fill_style: CanvasFillStyle,
    #[serde(default = "default_roughness")]
    pub(crate) roughness: f64,
    #[serde(default = "default_opacity")]
    pub(crate) opacity: u8,
    #[serde(default = "default_seed")]
    pub(crate) seed: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) points: Option<Vec<[f64; 2]>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) pressures: Option<Vec<f64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) font_size: Option<f64>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub(crate) bold: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub(crate) italic: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub(crate) underline: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub(crate) strike: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub(crate) text_box: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) audio_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) video_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) extension: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) volume: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) data_url: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub(crate) locked: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) start_binding: Option<CanvasArrowBinding>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) end_binding: Option<CanvasArrowBinding>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StudyNote {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) document: NoteDocument,
    pub(crate) updated_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NoteMediaCatalogItem {
    pub(crate) note_id: String,
    pub(crate) note_title: String,
    pub(crate) element_id: String,
    pub(crate) source: NoteMediaSource,
}

#[derive(Debug, Clone, Serialize)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub(crate) enum NoteMediaSource {
    Image { image_id: String },
    Audio { audio_id: String, extension: String },
    Video { video_id: String, extension: String },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NoteLoadIssue {
    pub(crate) file_name: String,
    pub(crate) message: String,
    pub(crate) recovery_path: Option<String>,
    pub(crate) recovered: bool,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NoteSummary {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) updated_at: u64,
    pub(crate) links: Vec<String>,
    pub(crate) has_content: bool,
    pub(crate) has_text: bool,
    pub(crate) study_content_characters: usize,
    pub(crate) study_content_words: usize,
    pub(crate) study_content_lines: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NoteLibrary {
    pub(crate) notes: Vec<StudyNote>,
    pub(crate) issues: Vec<NoteLoadIssue>,
    pub(crate) reference_titles: std::collections::HashMap<String, String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NoteSaveResult {
    pub(crate) note: StudyNote,
    pub(crate) cleanup_issues: Vec<NoteLoadIssue>,
}

pub(crate) struct NoteContentStats {
    pub(crate) note_count: usize,
    pub(crate) image_count: usize,
    pub(crate) audio_count: usize,
    pub(crate) video_count: usize,
    pub(crate) character_count: usize,
}
