//! JSON files in the app data directory.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::Serialize;

/// Files the Electron version (up to 4.2.0) kept in its own directory.
const LEGACY_FILES: [&str; 3] = ["settings.json", "profiles.json", "preferences.json"];
const LEGACY_DIRS: [&str; 2] = ["ffbeast-pit-house", "FFBeast Pit House"];

/// Reads a JSON file. A missing file is `None`. A damaged file is `None` too,
/// but is kept as `*.corrupt` so the next write cannot destroy it.
pub fn read<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let text = fs::read_to_string(path).ok()?;
    match serde_json::from_str(&text) {
        Ok(v) => Some(v),
        Err(e) => {
            log::error!("{} is damaged: {e}", path.display());
            let mut backup = path.as_os_str().to_owned();
            backup.push(".corrupt");
            if let Err(e) = fs::copy(path, &backup) {
                log::error!("cannot back it up: {e}");
            }
            None
        }
    }
}

/// Writes a JSON file through a temporary one, so a crash or power loss leaves
/// either the old or the new content, never half of it.
pub fn write<T: Serialize + ?Sized>(path: &Path, value: &T) -> Result<(), String> {
    let write = || -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        let mut file = fs::File::create(&tmp)?;
        file.write_all(&serde_json::to_vec_pretty(value)?)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    };
    write().map_err(|e| format!("Cannot save {}: {e}", path.display()))
}

/// Copies profiles and settings of the Electron version on first start. The
/// originals stay where they are.
pub fn import_legacy(roaming: &Path, data_dir: &Path) {
    if LEGACY_FILES.iter().any(|f| data_dir.join(f).exists()) {
        return;
    }
    let source: Option<PathBuf> = LEGACY_DIRS
        .iter()
        .map(|d| roaming.join(d))
        .find(|d| LEGACY_FILES.iter().any(|f| d.join(f).is_file()));
    let Some(source) = source else {
        return;
    };
    if let Err(e) = fs::create_dir_all(data_dir) {
        log::error!("cannot create {}: {e}", data_dir.display());
        return;
    }
    for file in LEGACY_FILES {
        let from = source.join(file);
        if from.is_file() {
            match fs::copy(&from, data_dir.join(file)) {
                Ok(_) => log::info!("imported {}", from.display()),
                Err(e) => log::error!("cannot import {}: {e}", from.display()),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    #[test]
    fn round_trip_and_overwrite() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("new/dir/a.json");
        assert_eq!(read::<Value>(&file), None);
        write(&file, &json!({"a": 1})).unwrap();
        write(&file, &json!({"a": 2})).unwrap();
        assert_eq!(read::<Value>(&file), Some(json!({"a": 2})));
        assert!(!file.with_extension("json.tmp").exists());
    }

    #[test]
    fn damaged_file_is_kept() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("profiles.json");
        fs::write(&file, "[{\"name\": ").unwrap();
        assert_eq!(read::<Value>(&file), None);
        write(&file, &json!([])).unwrap();
        let kept = fs::read_to_string(tmp.path().join("profiles.json.corrupt")).unwrap();
        assert_eq!(kept, "[{\"name\": ");
    }

    #[test]
    fn legacy_import_runs_once_and_keeps_originals() {
        let tmp = tempfile::tempdir().unwrap();
        let old = tmp.path().join("ffbeast-pit-house");
        let new = tmp.path().join("com.ffbeast.pithouse");
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("profiles.json"), "[1]").unwrap();

        import_legacy(tmp.path(), &new);
        assert_eq!(read::<Value>(&new.join("profiles.json")), Some(json!([1])));
        assert!(old.join("profiles.json").exists());

        write(&new.join("profiles.json"), &json!([2])).unwrap();
        import_legacy(tmp.path(), &new);
        assert_eq!(read::<Value>(&new.join("profiles.json")), Some(json!([2])));
    }
}
