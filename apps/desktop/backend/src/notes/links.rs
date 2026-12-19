use std::collections::{HashMap, HashSet};

use super::models::{CanvasElementType, NoteDocument, NoteElement, NoteSummary};
use crate::names::normalize_name;

pub(crate) fn note_title_indexes(
    notes: &[NoteSummary],
) -> (HashMap<String, String>, HashMap<String, String>) {
    let mut by_id = HashMap::new();
    for note in notes {
        by_id.insert(normalize_name(&note.id), note.id.clone());
    }

    let mut stable_notes = notes.iter().collect::<Vec<_>>();
    stable_notes.sort_by(|first, second| compare_note_creation(first, second));
    let mut by_title = HashMap::new();
    for note in stable_notes {
        let key = normalize_name(&note.title);
        if !key.is_empty() {
            by_title.entry(key).or_insert_with(|| note.id.clone());
        }
    }
    (by_id, by_title)
}

fn compare_note_creation(first: &NoteSummary, second: &NoteSummary) -> std::cmp::Ordering {
    match (uuid_v7_timestamp(&first.id), uuid_v7_timestamp(&second.id)) {
        (Some(first_time), Some(second_time)) => first_time
            .cmp(&second_time)
            .then_with(|| first.id.cmp(&second.id)),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => first.id.cmp(&second.id),
    }
}

fn uuid_v7_timestamp(id: &str) -> Option<u64> {
    let hexadecimal = id.replace('-', "");
    if hexadecimal.len() != 32
        || !hexadecimal.bytes().all(|byte| byte.is_ascii_hexdigit())
        || !hexadecimal.as_bytes().get(12)?.eq_ignore_ascii_case(&b'7')
    {
        return None;
    }
    u64::from_str_radix(&hexadecimal[..12], 16).ok()
}

fn map_text_outside_code(content: &str, mut rewrite: impl FnMut(&str) -> String) -> String {
    let mut fence_length = 0;
    let mut result = String::with_capacity(content.len());
    for line in content.split_inclusive('\n') {
        let trimmed = line.trim_start_matches([' ', '\t']);
        let ticks = trimmed.bytes().take_while(|byte| *byte == b'`').count();
        let fence = ticks >= 3 && !trimmed[ticks..].contains('`');
        if fence_length > 0 {
            if fence && ticks >= fence_length && trimmed[ticks..].trim().is_empty() {
                fence_length = 0;
            }
            result.push_str(line);
            continue;
        }
        if fence {
            fence_length = ticks;
            result.push_str(line);
            continue;
        }
        let mut cursor = 0;
        while let Some(relative_start) = line[cursor..].find('`') {
            let start = cursor + relative_start;
            result.push_str(&rewrite(&line[cursor..start]));
            let length = line[start..]
                .bytes()
                .take_while(|byte| *byte == b'`')
                .count();
            let mut search = start + length;
            let mut end = None;
            while let Some(relative_close) = line[search..].find('`') {
                let close = search + relative_close;
                let closing_length = line[close..]
                    .bytes()
                    .take_while(|byte| *byte == b'`')
                    .count();
                search = close + closing_length;
                if closing_length == length {
                    end = Some(search);
                    break;
                }
            }
            if let Some(end) = end {
                result.push_str(&line[start..end]);
                cursor = end;
            } else {
                result.push_str(&line[start..]);
                cursor = line.len();
                break;
            }
        }
        result.push_str(&rewrite(&line[cursor..]));
    }
    result
}

fn collect_reference_targets(text: &str, targets: &mut HashSet<String>) {
    if !text.contains("[[") {
        return;
    }
    map_text_outside_code(text, |prose| {
        let mut cursor = 0;
        while let Some(start) = prose[cursor..].find("[[") {
            let start = cursor + start + 2;
            let Some(end) = prose[start..].find("]]") else {
                break;
            };
            let end = start + end;
            let body = &prose[start..end];
            if !body.contains([']', '\r', '\n']) {
                let target = body
                    .split('|')
                    .next()
                    .unwrap_or_default()
                    .trim()
                    .to_string();
                if !target.is_empty() {
                    targets.insert(target);
                }
            }
            cursor = end + 2;
        }
        String::new()
    });
}

pub(crate) fn note_reference_targets(document: &NoteDocument) -> HashSet<String> {
    let mut targets = HashSet::new();
    match document {
        NoteDocument::Text { elements, .. } => {
            for element in elements {
                let NoteElement::Text { text, .. } = element else {
                    continue;
                };
                collect_reference_targets(text, &mut targets);
            }
        }
        NoteDocument::Canvas { elements, .. } => {
            for element in elements {
                if element.element_type != CanvasElementType::Text {
                    continue;
                }
                if let Some(text) = &element.text {
                    collect_reference_targets(text, &mut targets);
                }
            }
        }
    }
    targets
}

fn rewrite_prose_links(
    content: &str,
    previous_title: &str,
    next_title: &str,
    renamed_id: &str,
    notes_by_id: &HashMap<String, String>,
    notes_by_title: &HashMap<String, String>,
) -> String {
    let previous_key = normalize_name(previous_title);
    let mut rewritten = String::with_capacity(content.len());
    let mut cursor = 0;

    while let Some(relative_start) = content[cursor..].find("[[") {
        let start = cursor + relative_start;
        rewritten.push_str(&content[cursor..start]);
        let target_start = start + 2;
        let Some(relative_end) = content[target_start..].find("]]") else {
            rewritten.push_str(&content[start..]);
            return rewritten;
        };
        let end = target_start + relative_end;
        let body = &content[target_start..end];
        let separator = body.find('|').unwrap_or(body.len());
        let target = body[..separator].trim();
        let target_key = normalize_name(target);
        let explicit_id = notes_by_id.contains_key(&target_key);
        let resolved_id = notes_by_id
            .get(&target_key)
            .or_else(|| notes_by_title.get(&target_key));

        if target_key == previous_key
            && !explicit_id
            && resolved_id.is_some_and(|id| id == renamed_id)
        {
            rewritten.push_str("[[");
            rewritten.push_str(next_title);
            rewritten.push_str(&body[separator..]);
            rewritten.push_str("]]");
        } else {
            rewritten.push_str(&content[start..end + 2]);
        }
        cursor = end + 2;
    }

    rewritten.push_str(&content[cursor..]);
    rewritten
}

pub(crate) fn rename_resolved_note_links(
    document: &NoteDocument,
    previous_title: &str,
    next_title: &str,
    renamed_id: &str,
    notes_by_id: &HashMap<String, String>,
    notes_by_title: &HashMap<String, String>,
) -> (NoteDocument, bool) {
    let previous_key = normalize_name(previous_title);
    if notes_by_title.get(&previous_key).map(String::as_str) != Some(renamed_id) {
        return (document.clone(), false);
    }

    let rewrite = |text: &str| {
        map_text_outside_code(text, |prose| {
            rewrite_prose_links(
                prose,
                previous_title,
                next_title,
                renamed_id,
                notes_by_id,
                notes_by_title,
            )
        })
    };
    let mut changed = false;
    let mut updated = document.clone();
    match &mut updated {
        NoteDocument::Text { elements, .. } => {
            for element in elements {
                if let NoteElement::Text { text, .. } = element {
                    let rewritten = rewrite(text);
                    if *text != rewritten {
                        *text = rewritten;
                        changed = true;
                    }
                }
            }
        }
        NoteDocument::Canvas { elements, .. } => {
            for element in elements {
                if element.element_type != CanvasElementType::Text {
                    continue;
                }
                if let Some(text) = &mut element.text {
                    let rewritten = rewrite(text);
                    if *text != rewritten {
                        *text = rewritten;
                        changed = true;
                    }
                }
            }
        }
    }
    (updated, changed)
}
