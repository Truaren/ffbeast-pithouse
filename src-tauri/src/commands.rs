//! Commands callable from the UI.

use std::fs;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::games::GameWatcher;
use crate::pedals::plugin::PedalConfig;
use crate::pedals::{self, Pedals};
use crate::storage;
use crate::wheel::protocol::{Command, SettingWrite};
use crate::wheel::{Snapshot, Wheel};
use crate::AppState;

type Result<T> = std::result::Result<T, String>;

// ── Wheel ────────────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn wheel_snapshot(wheel: State<Wheel>) -> Result<Option<Snapshot>> {
    wheel.snapshot()
}

#[tauri::command(async)]
pub fn wheel_write(wheel: State<Wheel>, writes: Vec<SettingWrite>) -> Result<()> {
    wheel.write_settings(writes)
}

#[tauri::command(async)]
pub fn wheel_command(wheel: State<Wheel>, command: Command) -> Result<()> {
    wheel.command(command)
}

#[tauri::command(async)]
pub fn wheel_activate(wheel: State<Wheel>, key: String) -> Result<()> {
    wheel.activate(key)
}

// ── Pedals ───────────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn pedals_status(pedals: State<Pedals>) -> Result<pedals::Status> {
    pedals.status()
}

#[tauri::command(async)]
pub fn pedals_set_config(pedals: State<Pedals>, config: PedalConfig, save: bool) -> Result<()> {
    pedals.set_config(config)?;
    if save {
        pedals.save_config()?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn pedals_select(pedals: State<Pedals>, id: String) -> Result<()> {
    pedals.select(id)
}

#[tauri::command(async)]
pub fn pedals_start_recording(pedals: State<Pedals>) -> Result<()> {
    pedals.start_recording()
}

#[tauri::command(async)]
pub fn pedals_stop_recording(app: AppHandle, pedals: State<Pedals>) -> Result<Option<String>> {
    let text = pedals.stop_recording()?;
    save_with_dialog(&app, "pedal_debug.txt", "txt", &text)
}

#[tauri::command(async)]
pub fn pedals_readme(app: AppHandle, state: State<AppState>) -> Result<String> {
    let dir = app.path().resource_dir().map_err(|e| e.to_string())?;
    let text =
        fs::read_to_string(dir.join("pedals").join("README.md")).map_err(|e| e.to_string())?;
    Ok(text.replace(
        "{PEDALS_DIR}",
        &state.data_dir.join("pedals").to_string_lossy(),
    ))
}

// ── Stored data ──────────────────────────────────────────────────────────────

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DataFile {
    Profiles,
    Preferences,
}

impl DataFile {
    fn name(self) -> &'static str {
        match self {
            DataFile::Profiles => "profiles.json",
            DataFile::Preferences => "preferences.json",
        }
    }
}

#[tauri::command(async)]
pub fn load_data(state: State<AppState>, file: DataFile) -> Option<Value> {
    storage::read(&state.data_dir.join(file.name()))
}

#[tauri::command(async)]
pub fn save_data(state: State<AppState>, file: DataFile, value: Value) -> Result<()> {
    // Saves can arrive in parallel; they must not share a temporary file.
    let _guard = state.save_lock.lock().map_err(|e| e.to_string())?;
    storage::write(&state.data_dir.join(file.name()), &value)
}

// ── Desktop integration ──────────────────────────────────────────────────────

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub minimize_to_tray: bool,
    pub start_with_system: bool,
}

#[tauri::command(async)]
pub fn get_app_settings(app: AppHandle, state: State<AppState>) -> Result<AppSettings> {
    let mut settings = state.settings.lock().map_err(|e| e.to_string())?.clone();
    // The registry is the truth: the user may have changed it elsewhere.
    if let Ok(enabled) = app.autolaunch().is_enabled() {
        settings.start_with_system = enabled;
    }
    Ok(settings)
}

#[tauri::command(async)]
pub fn set_app_settings(
    app: AppHandle,
    state: State<AppState>,
    settings: AppSettings,
) -> Result<()> {
    let autostart = app.autolaunch();
    if autostart.is_enabled().unwrap_or(false) != settings.start_with_system {
        if settings.start_with_system {
            autostart.enable()
        } else {
            autostart.disable()
        }
        .map_err(|e| e.to_string())?;
    }
    storage::write(&state.data_dir.join("settings.json"), &settings)?;
    *state.settings.lock().map_err(|e| e.to_string())? = settings;
    Ok(())
}

/// Electron names that the hotkey parser does not know.
fn normalize_hotkey(hotkey: &str) -> String {
    hotkey
        .split('+')
        .map(|part| match part {
            "Return" => "Enter",
            "Plus" => "Equal",
            other => other,
        })
        .collect::<Vec<_>>()
        .join("+")
}

/// Sets or clears the global hotkey that recenters the wheel.
#[tauri::command(async)]
pub fn set_recenter_hotkey(app: AppHandle, hotkey: Option<String>) -> Result<()> {
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(|e| e.to_string())?;
    let Some(hotkey) = hotkey else {
        return Ok(());
    };
    shortcuts
        .on_shortcut(
            normalize_hotkey(&hotkey).as_str(),
            |app, _shortcut, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                // Runs on the UI thread, so do not wait for the device here.
                let app = app.clone();
                std::thread::spawn(move || {
                    let error = app.state::<Wheel>().command(Command::ResetCenter).err();
                    let _ = app.emit("wheel:recentered", error);
                });
            },
        )
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn watch_games(watcher: State<GameWatcher>, executables: Vec<String>) {
    watcher.watch(executables);
}

/// Lets the user pick an .exe and returns its file name.
#[tauri::command(async)]
pub fn pick_executable(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .set_title("Select Game Executable")
        .add_filter("Executables", &["exe"])
        .blocking_pick_file()
        .and_then(|f| f.into_path().ok())
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
}

/// Asks where to save `content`. Returns the path, or `None` if cancelled.
#[tauri::command(async)]
pub fn export_json(app: AppHandle, name: String, content: String) -> Result<Option<String>> {
    save_with_dialog(&app, &name, "json", &content)
}

fn save_with_dialog(
    app: &AppHandle,
    name: &str,
    extension: &str,
    content: &str,
) -> Result<Option<String>> {
    let name: String = name
        .chars()
        .map(|c| {
            if r#"<>:"/\|?*"#.contains(c) || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let Some(file) = app
        .dialog()
        .file()
        .set_file_name(name)
        .add_filter(extension.to_uppercase(), &[extension])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri_plugin_global_shortcut::Shortcut;

    #[test]
    fn hotkeys_from_both_versions_parse() {
        for key in [
            // Electron 4.x, Settings page and Dashboard
            "CommandOrControl+Shift+R",
            "Alt+Return",
            "CommandOrControl+Plus",
            "num5",
            "F9",
            "Up",
            // this version
            "CommandOrControl+Alt+KeyC",
            "Alt+Digit1",
            "Numpad0",
            "Alt+ArrowUp",
            "CommandOrControl+Space",
        ] {
            let normalized = normalize_hotkey(key);
            assert!(normalized.parse::<Shortcut>().is_ok(), "{key}");
        }
    }
}
