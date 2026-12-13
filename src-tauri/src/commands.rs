//! Commands callable from the UI.

use std::fs;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::diagnostics::{self, Crash};
use crate::games::GameWatcher;
use crate::pedals::plugin::PedalConfig;
use crate::pedals::scan::Choices;
use crate::pedals::{self, Pedals};
use crate::report::{self, Report};
use crate::storage;
use crate::updater::{self, Asset, Release};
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
pub fn pedals_scan(pedals: State<Pedals>, on: bool, definition: Option<String>) -> Result<()> {
    pedals.scan(on, definition)
}

#[tauri::command(async)]
pub fn pedals_use_found(pedals: State<Pedals>, device: String, choices: Choices) -> Result<()> {
    pedals.use_found(device, choices)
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
    log::info!(
        "app settings: tray {}, start with Windows {}",
        settings.minimize_to_tray,
        settings.start_with_system
    );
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
    log::info!("recenter hotkey: {hotkey}");
    shortcuts
        .on_shortcut(
            normalize_hotkey(&hotkey).as_str(),
            |app, _shortcut, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                // Runs on the UI thread, so do not wait for the device here.
                let app = app.clone();
                log::info!("recenter hotkey pressed");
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

// ── Diagnostics ──────────────────────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    just_updated: bool,
}

#[tauri::command]
pub fn app_info(app: AppHandle, state: State<AppState>) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        just_updated: state.just_updated,
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AppFolder {
    Data,
    Logs,
}

/// Opens the folder with the settings or the logs in Explorer.
#[tauri::command(async)]
pub fn open_app_folder(app: AppHandle, state: State<AppState>, folder: AppFolder) -> Result<()> {
    use tauri_plugin_opener::OpenerExt;
    let path = match folder {
        AppFolder::Data => state.data_dir.clone(),
        AppFolder::Logs => app.path().app_log_dir().map_err(|e| e.to_string())?,
    };
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

/// Errors of the UI go into the same log as those of the backend.
#[tauri::command]
pub fn log_ui(level: String, message: String) {
    diagnostics::log_ui(&level, &message);
}

/// A crash of an earlier run that was neither reported nor dismissed.
#[tauri::command(async)]
pub fn crash_pending(state: State<AppState>) -> Option<Crash> {
    diagnostics::pending_crash(&state.data_dir)
}

#[tauri::command(async)]
pub fn crash_dismiss(state: State<AppState>) {
    diagnostics::dismiss_crash(&state.data_dir);
}

#[tauri::command(async)]
pub fn report_build(app: AppHandle, message: String, contact: String, context: Value) -> Report {
    report::build(&app, &message, &contact, &context)
}

/// Sends a report with the message of the user, and the diagnostics if
/// `attach`. A crash that was waiting to be reported counts as reported.
#[tauri::command(async)]
pub fn report_send(
    app: AppHandle,
    state: State<AppState>,
    message: String,
    contact: String,
    context: Value,
    attach: bool,
) -> Result<()> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static LAST_SENT: AtomicU64 = AtomicU64::new(0);
    let now = diagnostics::now_secs();
    if now.saturating_sub(LAST_SENT.load(Ordering::Relaxed)) < 20 {
        return Err("A report was just sent. Please wait a moment".into());
    }
    let crash = diagnostics::pending_crash(&state.data_dir).is_some();
    let built = attach.then(|| report::build(&app, &message, &contact, &context));
    let version = app.package_info().version.to_string();
    let embed = report::embed(built.as_ref(), &message, &contact, crash, &version);
    report::send(built.as_ref(), embed)?;
    LAST_SENT.store(now, Ordering::Relaxed);
    log::info!("report sent");
    if crash {
        diagnostics::dismiss_crash(&state.data_dir);
    }
    Ok(())
}

// ── Updates ──────────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn update_check(app: AppHandle, prereleases: bool) -> Result<Release> {
    // Stable channel: releases only. Preview channel: pre-releases too. A
    // preview version on the stable channel waits for the next release, since
    // nothing is ever downgraded.
    let current = app.package_info().version.to_string();
    let channel = if prereleases { "preview" } else { "stable" };
    match updater::check(&current, prereleases) {
        Ok(release) => {
            log::info!(
                "update check ({channel}): newest {}, {}",
                release.version,
                if release.newer {
                    "newer than this one"
                } else {
                    "nothing new"
                }
            );
            Ok(release)
        }
        Err(e) => {
            log::warn!("update check ({channel}) failed: {e}");
            Err(e)
        }
    }
}

#[derive(Clone, Serialize)]
struct Progress {
    received: u64,
    total: u64,
}

/// Downloads and installs `asset`, starts the new version and quits. Returns
/// only if something went wrong.
#[tauri::command(async)]
pub fn update_install(app: AppHandle, asset: Asset) -> Result<()> {
    let install = updater::install_dir()?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_name = exe
        .file_name()
        .ok_or("The program name is unknown")?
        .to_string_lossy()
        .into_owned();
    let staging = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("updates");
    log::info!("downloading update {}", asset.name);
    let result = (|| {
        let zip = updater::download(&asset, &staging, |received, total| {
            let _ = app.emit("update:progress", Progress { received, total });
        })?;
        let _ = app.emit("update:installing", ());
        let unpacked = updater::unpack(&zip, &staging.join("files"))?;
        updater::swap(&unpacked, &install, &exe_name)?;
        updater::restart(&install, &exe_name)
    })();
    match result {
        Ok(()) => {
            log::info!("update installed, restarting");
            app.exit(0);
            Ok(())
        }
        Err(e) => {
            log::error!("update failed: {e}");
            let _ = fs::remove_dir_all(&staging);
            Err(e)
        }
    }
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
