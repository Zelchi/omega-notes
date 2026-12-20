use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use uuid::Uuid;

use crate::storage::atomic_write;

const IMAGE_EXTENSIONS: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"];

fn image_store_dir(notes_directory: &Path) -> Result<PathBuf, String> {
    let vault_directory = notes_directory
        .parent()
        .ok_or_else(|| "Pasta de notas sem um Vault válido.".to_string())?;
    Ok(vault_directory.join("images"))
}

fn verify_image_directory(folder: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(folder) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            Err("A pasta de imagens não é um diretório seguro.".to_string())
        }
        Ok(_) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!(
            "Não foi possível verificar a pasta de imagens: {error}"
        )),
    }
}

pub(super) fn extension_from_bytes(bytes: &[u8]) -> Result<&'static str, String> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Ok("png");
    }
    if bytes.starts_with(b"\xff\xd8\xff") {
        return Ok("jpg");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Ok("gif");
    }
    if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        return Ok("webp");
    }
    if bytes.starts_with(b"BM") {
        return Ok("bmp");
    }
    if bytes.get(4..8) == Some(b"ftyp")
        && bytes
            .get(8..12)
            .is_some_and(|brand| brand.starts_with(b"avif") || brand.starts_with(b"avis"))
    {
        return Ok("avif");
    }

    Err("O arquivo não é uma imagem compatível.".to_string())
}

pub(super) fn extension_from_path(source_path: &Path) -> Result<&'static str, String> {
    let mut file = fs::File::open(source_path)
        .map_err(|error| format!("Não foi possível abrir a imagem: {error}"))?;
    let mut header = [0u8; 12];
    let count = file
        .read(&mut header)
        .map_err(|error| format!("Não foi possível ler a imagem: {error}"))?;
    extension_from_bytes(&header[..count])
}

fn find_identical_image(images: &Path, bytes: &[u8]) -> Result<Option<String>, String> {
    let entries = fs::read_dir(images)
        .map_err(|error| format!("Não foi possível ler a pasta de imagens: {error}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(extension) = path.extension().and_then(|value| value.to_str()) else {
            continue;
        };
        if !IMAGE_EXTENSIONS.contains(&extension) {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|value| value.to_str()) else {
            continue;
        };
        if Uuid::parse_str(stem)
            .ok()
            .is_none_or(|uuid| uuid.to_string() != stem)
        {
            continue;
        }
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        if metadata.file_type().is_symlink()
            || !metadata.is_file()
            || metadata.len() != bytes.len() as u64
        {
            continue;
        }
        if fs::read(&path).ok().as_deref() == Some(bytes) {
            return Ok(Some(stem.to_string()));
        }
    }
    Ok(None)
}

pub(super) fn store_unique_bytes(
    directory: &Path,
    image_id: &str,
    extension: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let images = image_store_dir(directory)?;
    fs::create_dir_all(&images)
        .map_err(|error| format!("Não foi possível criar a pasta de imagens: {error}"))?;
    if let Some(existing) = find_identical_image(&images, bytes)? {
        return Ok(existing);
    }
    atomic_write(&images.join(format!("{image_id}.{extension}")), bytes, None)?;
    Ok(image_id.to_string())
}

pub(super) fn resolve_image_path(directory: &Path, image_id: &str) -> Result<PathBuf, String> {
    let images = image_store_dir(directory)?;
    if !verify_image_directory(&images)? {
        return Err("Imagem não encontrada.".to_string());
    }
    for extension in IMAGE_EXTENSIONS {
        let path = images.join(format!("{image_id}.{extension}"));
        let metadata = match fs::symlink_metadata(&path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(format!("Não foi possível verificar a imagem: {error}")),
        };
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            continue;
        }
        return Ok(path);
    }
    Err("Imagem não encontrada.".to_string())
}

pub(super) fn remove_image(directory: &Path, image_id: &str) -> Result<usize, String> {
    uuid::Uuid::parse_str(image_id).map_err(|_| "Identificador de imagem inválido.".to_string())?;
    let images = image_store_dir(directory)?;
    if !verify_image_directory(&images)? {
        return Ok(0);
    }
    let mut removed = 0;
    for extension in IMAGE_EXTENSIONS {
        let path = images.join(format!("{image_id}.{extension}"));
        let metadata = match fs::symlink_metadata(&path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(format!("Não foi possível verificar a imagem: {error}")),
        };
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            continue;
        }
        match fs::remove_file(path) {
            Ok(()) => removed += 1,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("Não foi possível apagar a imagem: {error}")),
        }
    }
    Ok(removed)
}
