use std::collections::{HashMap, HashSet};

use uuid::Uuid;

use super::models::{
    CanvasElement, CanvasElementType, NoteDocument, NoteElement, PageSize, TextAlignment,
};

const MAX_CANVAS_ELEMENTS: usize = 2_000;
const MAX_CANVAS_POINTS: usize = 5_000;
const MAX_COORDINATE: f64 = 100_000.0;
const MAX_ROTATION: f64 = 3_600.0;
const MAX_SEED: u32 = 2_147_483_647;
const MAX_DATA_URL_LENGTH: usize = 16_000_000;

pub(crate) fn empty_document() -> NoteDocument {
    NoteDocument::Text {
        version: 1,
        page: PageSize {
            width: 794.0,
            height: 1123.0,
        },
        elements: vec![NoteElement::Text {
            id: Uuid::now_v7().to_string(),
            x: 32.0,
            y: 32.0,
            width: 728.0,
            height: 44.0,
            text: String::new(),
            alignment: TextAlignment::Left,
            paragraph_alignments: Vec::new(),
        }],
    }
}

pub(crate) fn empty_canvas_document() -> NoteDocument {
    NoteDocument::Canvas {
        version: 1,
        background: "#18181a".into(),
        grid: true,
        elements: Vec::new(),
    }
}

fn validate_text_document(
    version: &u8,
    page: &PageSize,
    elements: &[NoteElement],
) -> Result<(), String> {
    if *version != 1 {
        return Err("Formato de documento Ômega Notes incompatível.".to_string());
    }
    if !page.width.is_finite()
        || !page.height.is_finite()
        || page.width <= 0.0
        || page.height <= 0.0
    {
        return Err("Dimensões de nota inválidas.".to_string());
    }
    if elements
        .iter()
        .filter(|element| matches!(element, NoteElement::Text { .. }))
        .count()
        != 1
    {
        return Err("O documento deve conter exatamente um bloco de texto.".to_string());
    }
    for element in elements {
        match element {
            NoteElement::Text {
                id,
                x,
                y,
                width,
                height,
                text,
                paragraph_alignments,
                ..
            } => {
                if !paragraph_alignments.is_empty()
                    && paragraph_alignments.len() != text.split('\n').count()
                {
                    return Err("Alinhamentos de parágrafos inválidos.".to_string());
                }
                if ![x, y, width, height].iter().all(|value| value.is_finite())
                    || *width <= 0.0
                    || *height < 0.0
                    || Uuid::parse_str(id).is_err()
                {
                    return Err("Dimensões de texto inválidas.".to_string());
                }
            }
            NoteElement::Image {
                id,
                x,
                y,
                width,
                height,
                image_id,
            } => {
                if ![x, y, width, height].iter().all(|value| value.is_finite())
                    || *width <= 0.0
                    || *height < 0.0
                    || Uuid::parse_str(id).is_err()
                    || Uuid::parse_str(image_id).is_err()
                {
                    return Err("Dimensões ou identificador de imagem inválidos.".to_string());
                }
            }
            NoteElement::Audio {
                id,
                x,
                y,
                width,
                height,
                audio_id,
                extension,
                volume,
            } => {
                if ![x, y, width, height, volume]
                    .iter()
                    .all(|value| value.is_finite())
                    || *width <= 0.0
                    || *height <= 0.0
                    || !(0.0..=1.0).contains(volume)
                    || Uuid::parse_str(id).is_err()
                    || Uuid::parse_str(audio_id).is_err()
                    || !crate::media::is_supported_extension("audio", extension)
                {
                    return Err(
                        "Dimensões, volume ou identificador de áudio inválidos.".to_string()
                    );
                }
            }
            NoteElement::Video {
                id,
                x,
                y,
                width,
                height,
                video_id,
                extension,
            } => {
                if ![x, y, width, height].iter().all(|value| value.is_finite())
                    || *width <= 0.0
                    || *height <= 0.0
                    || Uuid::parse_str(id).is_err()
                    || Uuid::parse_str(video_id).is_err()
                    || !crate::media::is_supported_extension("video", extension)
                {
                    return Err("Dimensões ou identificador de vídeo inválidos.".to_string());
                }
            }
        }
    }
    Ok(())
}

fn valid_canvas_text(value: &str, max_chars: usize) -> bool {
    let trimmed = value.trim();
    !trimmed.is_empty() && value.chars().count() <= max_chars
}

fn in_range(value: f64, min: f64, max: f64) -> bool {
    value.is_finite() && value >= min && value <= max
}

fn valid_canonical_uuid(value: &str) -> bool {
    Uuid::parse_str(value).is_ok_and(|uuid| uuid.to_string() == value)
}

fn valid_media_id(value: &Option<String>) -> Result<Option<&str>, String> {
    match value {
        Some(id) if valid_canonical_uuid(id) => Ok(Some(id)),
        Some(_) => Err("Identificador de mídia inválido.".into()),
        None => Ok(None),
    }
}

fn valid_data_url(value: &Option<String>) -> Result<bool, String> {
    match value {
        Some(url) if url.starts_with("data:") && url.len() <= MAX_DATA_URL_LENGTH => Ok(true),
        Some(_) => Err("Conteúdo de mídia inválido.".into()),
        None => Ok(false),
    }
}

fn validate_canvas_element(
    element: &CanvasElement,
    ids: &mut HashSet<String>,
) -> Result<(), String> {
    if !valid_canonical_uuid(&element.id) || !ids.insert(element.id.clone()) {
        return Err("Identificador de elemento de canvas inválido.".into());
    }
    if !in_range(element.x, -MAX_COORDINATE, MAX_COORDINATE)
        || !in_range(element.y, -MAX_COORDINATE, MAX_COORDINATE)
        || !in_range(element.width, -MAX_COORDINATE, MAX_COORDINATE)
        || !in_range(element.height, -MAX_COORDINATE, MAX_COORDINATE)
        || !in_range(element.rotation, -MAX_ROTATION, MAX_ROTATION)
        || !valid_canvas_text(&element.stroke, 32)
        || !valid_canvas_text(&element.fill, 32)
        || !in_range(element.stroke_width, 1.0, 32.0)
        || !in_range(element.roughness, 0.0, 4.0)
        || element.opacity > 100
        || element.seed == 0
        || element.seed > MAX_SEED
    {
        return Err("Elemento de canvas inválido.".into());
    }
    if let Some(points) = &element.points {
        if points.len() > MAX_CANVAS_POINTS
            || points.iter().any(|[x, y]| {
                !in_range(*x, -MAX_COORDINATE, MAX_COORDINATE)
                    || !in_range(*y, -MAX_COORDINATE, MAX_COORDINATE)
            })
        {
            return Err("Traço de canvas inválido.".into());
        }
    }
    if let Some(pressures) = &element.pressures {
        if pressures.len() > MAX_CANVAS_POINTS
            || pressures.iter().any(|value| !in_range(*value, 0.0, 1.0))
        {
            return Err("Pressão de canvas inválida.".into());
        }
    }
    if let Some(text) = &element.text {
        if text.chars().count() > 4000 {
            return Err("Texto de canvas inválido.".into());
        }
    }
    if let Some(font_size) = element.font_size {
        if !in_range(font_size, 8.0, 128.0) {
            return Err("Tamanho de texto de canvas inválido.".into());
        }
    }
    for binding in [&element.start_binding, &element.end_binding]
        .into_iter()
        .flatten()
    {
        if !valid_canonical_uuid(&binding.element_id)
            || binding.element_id == element.id
            || !in_range(binding.anchor[0], 0.0, 1.0)
            || !in_range(binding.anchor[1], 0.0, 1.0)
        {
            return Err("Ligação de seta de canvas inválida.".into());
        }
        if element.element_type != CanvasElementType::Arrow {
            return Err("Ligação de seta em elemento inválido.".into());
        }
    }
    let image_id = valid_media_id(&element.image_id)?;
    let audio_id = valid_media_id(&element.audio_id)?;
    let video_id = valid_media_id(&element.video_id)?;
    let has_data_url = valid_data_url(&element.data_url)?;
    match element.element_type {
        CanvasElementType::Image
            if !(element.width > 0.0 && element.height > 0.0)
                || (image_id.is_none() && !has_data_url) =>
        {
            return Err("Imagem de canvas inválida.".into());
        }
        CanvasElementType::Audio => {
            let extension = element.extension.as_deref().unwrap_or("");
            if !(element.width > 0.0 && element.height > 0.0)
                || (audio_id.is_none() && !has_data_url)
                || !crate::media::is_supported_extension("audio", extension)
                || element
                    .volume
                    .is_some_and(|volume| !in_range(volume, 0.0, 1.0))
            {
                return Err("Áudio de canvas inválido.".into());
            }
        }
        CanvasElementType::Video => {
            let extension = element.extension.as_deref().unwrap_or("");
            if !(element.width > 0.0 && element.height > 0.0)
                || (video_id.is_none() && !has_data_url)
                || !crate::media::is_supported_extension("video", extension)
            {
                return Err("Vídeo de canvas inválido.".into());
            }
        }
        _ => {}
    }
    Ok(())
}

fn validate_canvas_document(
    version: &u8,
    background: &str,
    elements: &[CanvasElement],
) -> Result<(), String> {
    if *version != 1 || !valid_canvas_text(background, 32) || elements.len() > MAX_CANVAS_ELEMENTS {
        return Err("Documento de canvas inválido.".into());
    }
    let mut ids = HashSet::with_capacity(elements.len());
    for element in elements {
        validate_canvas_element(element, &mut ids)?;
    }
    let by_id: HashMap<&str, &CanvasElement> = elements
        .iter()
        .map(|element| (element.id.as_str(), element))
        .collect();
    for element in elements {
        for binding in [&element.start_binding, &element.end_binding]
            .into_iter()
            .flatten()
        {
            let Some(target) = by_id.get(binding.element_id.as_str()) else {
                return Err("Ligação de seta aponta para elemento inexistente.".into());
            };
            if !matches!(
                target.element_type,
                CanvasElementType::Rectangle
                    | CanvasElementType::Ellipse
                    | CanvasElementType::Diamond
                    | CanvasElementType::Text
            ) {
                return Err("Ligação de seta aponta para elemento inválido.".into());
            }
        }
    }
    Ok(())
}

pub(crate) fn validate_document(document: &NoteDocument) -> Result<(), String> {
    match document {
        NoteDocument::Text {
            version,
            page,
            elements,
        } => validate_text_document(version, page, elements),
        NoteDocument::Canvas {
            version,
            background,
            elements,
            ..
        } => validate_canvas_document(version, background, elements),
    }
}

pub(crate) fn document_kind(document: &NoteDocument) -> super::models::NoteKind {
    match document {
        NoteDocument::Text { .. } => super::models::NoteKind::Note,
        NoteDocument::Canvas { .. } => super::models::NoteKind::Canvas,
    }
}

pub(crate) fn document_text(document: &NoteDocument) -> String {
    match document {
        NoteDocument::Text { elements, .. } => elements
            .iter()
            .filter_map(|element| match element {
                NoteElement::Text { text, .. } => Some(text.as_str()),
                _ => None,
            })
            .collect::<Vec<_>>()
            .join("\n"),
        NoteDocument::Canvas { elements, .. } => elements
            .iter()
            .filter_map(|element| match element.element_type {
                CanvasElementType::Text => element.text.as_deref(),
                _ => None,
            })
            .collect::<Vec<_>>()
            .join("\n"),
    }
}

fn canvas_media_ids(
    elements: &[CanvasElement],
    element_type: CanvasElementType,
    select: fn(&CanvasElement) -> Option<&String>,
) -> HashSet<String> {
    elements
        .iter()
        .filter(|element| element.element_type == element_type)
        .filter_map(|element| select(element).cloned())
        .collect()
}

pub(crate) fn audio_ids_in_document(document: &NoteDocument) -> HashSet<String> {
    match document {
        NoteDocument::Text { elements, .. } => elements
            .iter()
            .filter_map(|element| match element {
                NoteElement::Audio { audio_id, .. } => {
                    Uuid::parse_str(audio_id).ok().map(|uuid| uuid.to_string())
                }
                _ => None,
            })
            .collect(),
        NoteDocument::Canvas { elements, .. } => {
            canvas_media_ids(elements, CanvasElementType::Audio, |element| {
                element.audio_id.as_ref()
            })
        }
    }
}

pub(crate) fn video_ids_in_document(document: &NoteDocument) -> HashSet<String> {
    match document {
        NoteDocument::Text { elements, .. } => elements
            .iter()
            .filter_map(|element| match element {
                NoteElement::Video { video_id, .. } => {
                    Uuid::parse_str(video_id).ok().map(|uuid| uuid.to_string())
                }
                _ => None,
            })
            .collect(),
        NoteDocument::Canvas { elements, .. } => {
            canvas_media_ids(elements, CanvasElementType::Video, |element| {
                element.video_id.as_ref()
            })
        }
    }
}

pub(crate) fn image_ids_in_document(document: &NoteDocument) -> HashSet<String> {
    match document {
        NoteDocument::Text { elements, .. } => elements
            .iter()
            .filter_map(|element| match element {
                NoteElement::Image { image_id, .. } => Some(image_id.clone()),
                _ => None,
            })
            .collect(),
        NoteDocument::Canvas { elements, .. } => {
            canvas_media_ids(elements, CanvasElementType::Image, |element| {
                element.image_id.as_ref()
            })
        }
    }
}

fn canvas_element_matches_media(element: &CanvasElement, media_type: &str, media_id: &str) -> bool {
    match media_type {
        "image" => {
            element.element_type == CanvasElementType::Image
                && element.image_id.as_deref() == Some(media_id)
        }
        "audio" => {
            element.element_type == CanvasElementType::Audio
                && element.audio_id.as_deref() == Some(media_id)
        }
        "video" => {
            element.element_type == CanvasElementType::Video
                && element.video_id.as_deref() == Some(media_id)
        }
        _ => false,
    }
}

pub(crate) fn remove_media_reference_from_document(
    document: &mut NoteDocument,
    media_type: &str,
    media_id: &str,
) -> bool {
    match document {
        NoteDocument::Text { elements, .. } => {
            let before = elements.len();
            elements.retain(|element| {
                !matches!(
                    (media_type, element),
                    ("image", NoteElement::Image { image_id: current, .. })
                        | ("audio", NoteElement::Audio { audio_id: current, .. })
                        | ("video", NoteElement::Video { video_id: current, .. })
                        if current == media_id
                )
            });
            elements.len() != before
        }
        NoteDocument::Canvas { elements, .. } => {
            let before = elements.len();
            elements.retain(|element| !canvas_element_matches_media(element, media_type, media_id));
            elements.len() != before
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::models::NoteKind;

    fn canvas_json() -> serde_json::Value {
        serde_json::json!({
            "format": "omega-canvas",
            "version": 1,
            "background": "#18181a",
            "grid": true,
            "elements": [
                {
                    "id": "00000000-0000-4000-8000-000000000001",
                    "type": "text",
                    "x": 10.0,
                    "y": 20.0,
                    "text": "Canvas text",
                    "fontSize": 22.0
                },
                {
                    "id": "00000000-0000-4000-8000-000000000002",
                    "type": "image",
                    "x": 0.0,
                    "y": 0.0,
                    "width": 120.0,
                    "height": 80.0,
                    "imageId": "00000000-0000-4000-8000-000000000010"
                },
                {
                    "id": "00000000-0000-4000-8000-000000000003",
                    "type": "audio",
                    "x": 0.0,
                    "y": 0.0,
                    "width": 340.0,
                    "height": 54.0,
                    "audioId": "00000000-0000-4000-8000-000000000011",
                    "extension": "mp3",
                    "volume": 0.5
                },
                {
                    "id": "00000000-0000-4000-8000-000000000004",
                    "type": "video",
                    "x": 0.0,
                    "y": 0.0,
                    "width": 360.0,
                    "height": 203.0,
                    "videoId": "00000000-0000-4000-8000-000000000012",
                    "extension": "mp4"
                }
            ]
        })
    }

    #[test]
    fn canvas_document_validates_extracts_text_and_media_ids() {
        let document: NoteDocument = serde_json::from_value(canvas_json()).unwrap();
        validate_document(&document).unwrap();
        assert_eq!(document_kind(&document), NoteKind::Canvas);
        assert_eq!(document_text(&document), "Canvas text");
        assert_eq!(
            image_ids_in_document(&document),
            HashSet::from(["00000000-0000-4000-8000-000000000010".to_string()])
        );
        assert_eq!(
            audio_ids_in_document(&document),
            HashSet::from(["00000000-0000-4000-8000-000000000011".to_string()])
        );
        assert_eq!(
            video_ids_in_document(&document),
            HashSet::from(["00000000-0000-4000-8000-000000000012".to_string()])
        );
        let encoded = serde_json::to_value(&document).unwrap();
        assert_eq!(encoded["format"], "omega-canvas");
    }

    #[test]
    fn canvas_document_removes_media_references_and_rejects_invalid_elements() {
        let mut document: NoteDocument = serde_json::from_value(canvas_json()).unwrap();
        assert!(remove_media_reference_from_document(
            &mut document,
            "image",
            "00000000-0000-4000-8000-000000000010"
        ));
        let NoteDocument::Canvas { elements, .. } = &document else {
            panic!("expected canvas");
        };
        assert_eq!(elements.len(), 3);
        assert!(!remove_media_reference_from_document(
            &mut document,
            "audio",
            "00000000-0000-4000-8000-000000000099"
        ));
        validate_document(&document).unwrap();

        let mut invalid = canvas_json();
        invalid["elements"][0]["id"] = "not-a-uuid".into();
        let invalid: NoteDocument = serde_json::from_value(invalid).unwrap();
        assert!(validate_document(&invalid).is_err());

        let mut missing_source = canvas_json();
        missing_source["elements"][1]
            .as_object_mut()
            .unwrap()
            .remove("imageId");
        let missing_source: NoteDocument = serde_json::from_value(missing_source).unwrap();
        assert!(validate_document(&missing_source).is_err());

        let mut duplicate = canvas_json();
        duplicate["elements"][1]["id"] = duplicate["elements"][0]["id"].clone();
        let duplicate: NoteDocument = serde_json::from_value(duplicate).unwrap();
        assert!(validate_document(&duplicate).is_err());
    }

    #[test]
    fn canvas_document_preserves_text_box_and_formatting_flags() {
        let mut raw = canvas_json();
        for key in ["bold", "italic", "underline", "strike", "textBox"] {
            raw["elements"][0][key] = true.into();
        }
        let document: NoteDocument = serde_json::from_value(raw).unwrap();
        validate_document(&document).unwrap();
        let encoded = serde_json::to_value(&document).unwrap();
        for key in ["bold", "italic", "underline", "strike", "textBox"] {
            assert_eq!(encoded["elements"][0][key], true, "missing {key}");
        }

        let default_document: NoteDocument = serde_json::from_value(canvas_json()).unwrap();
        let encoded_default = serde_json::to_value(&default_document).unwrap();
        for key in ["bold", "italic", "underline", "strike", "textBox"] {
            assert!(encoded_default["elements"][0].get(key).is_none(), "unexpected {key}");
        }
    }

    #[test]
    fn canvas_document_preserves_arrow_bindings_and_rejects_invalid_ones() {
        let shape_id = "00000000-0000-4000-8000-000000000010";
        let arrow_id = "00000000-0000-4000-8000-000000000011";
        let text_id = "00000000-0000-4000-8000-000000000012";
        let mut raw = canvas_json();
        raw["elements"] = serde_json::json!([
            {
                "id": shape_id,
                "type": "rectangle",
                "x": 100.0,
                "y": 100.0,
                "width": 200.0,
                "height": 120.0
            },
            {
                "id": arrow_id,
                "type": "arrow",
                "x": 0.0,
                "y": 0.0,
                "width": 100.0,
                "height": 100.0,
                "points": [[0.0, 100.0], [100.0, 0.0]],
                "startBinding": { "elementId": text_id, "anchor": [0.25, 0.5] },
                "endBinding": { "elementId": shape_id, "anchor": [0.5, 1.0] }
            },
            {
                "id": text_id,
                "type": "text",
                "x": 0.0,
                "y": 0.0,
                "width": 80.0,
                "height": 24.0,
                "text": "Label"
            }
        ]);
        let document: NoteDocument = serde_json::from_value(raw).unwrap();
        validate_document(&document).unwrap();
        let encoded = serde_json::to_value(&document).unwrap();
        assert_eq!(
            encoded["elements"][1]["startBinding"],
            serde_json::json!({ "elementId": text_id, "anchor": [0.25, 0.5] })
        );
        assert_eq!(
            encoded["elements"][1]["endBinding"],
            serde_json::json!({ "elementId": shape_id, "anchor": [0.5, 1.0] })
        );

        let mut missing_target = serde_json::to_value(&document).unwrap();
        missing_target["elements"][1]["endBinding"]["elementId"] =
            serde_json::json!("00000000-0000-4000-8000-000000000099");
        let missing_target: NoteDocument = serde_json::from_value(missing_target).unwrap();
        assert!(validate_document(&missing_target).is_err());

        let mut invalid_anchor = serde_json::to_value(&document).unwrap();
        invalid_anchor["elements"][1]["endBinding"]["anchor"] = serde_json::json!([1.5, 1.0]);
        let invalid_anchor: NoteDocument = serde_json::from_value(invalid_anchor).unwrap();
        assert!(validate_document(&invalid_anchor).is_err());

        let mut non_arrow_binding = serde_json::to_value(&document).unwrap();
        non_arrow_binding["elements"][0]["startBinding"] =
            serde_json::json!({ "elementId": arrow_id, "anchor": [0.0, 0.0] });
        let non_arrow_binding: NoteDocument =
            serde_json::from_value(non_arrow_binding).unwrap();
        assert!(validate_document(&non_arrow_binding).is_err());
    }

    #[test]
    fn text_and_canvas_documents_keep_their_serde_formats() {
        assert_eq!(
            serde_json::to_value(empty_document()).unwrap()["format"],
            "omega-document"
        );
        assert_eq!(
            serde_json::to_value(empty_canvas_document()).unwrap()["format"],
            "omega-canvas"
        );
    }
}
