mod commands;
mod diagnostics;
mod games;
mod hid;
mod pedals;
mod report;
mod storage;
mod updater;
mod wheel;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use commands::AppSettings;
use games::GameWatcher;
use pedals::{PedalEvent, Pedals};
use wheel::{Wheel, WheelEvent};

/// Passed by autostart, so the app can start in the tray.
const HIDDEN_ARG: &str = "--hidden";

pub struct AppState {
    data_dir: PathBuf,
    settings: Mutex<AppSettings>,
    save_lock: Mutex<()>,
    /// Started by the updater of the previous version.
    just_updated: bool,
}

/// The process ID of the version that started this one after an update.
fn updated_from() -> Option<u32> {
    let args: Vec<String> = std::env::args().collect();
    let at = args.iter().position(|a| a == updater::UPDATED_FROM_ARG)?;
    args.get(at + 1)?.parse().ok()
}

pub fn run() {
    let started = Instant::now();
    // The old version still runs for a moment. It must be gone before the
    // single instance check, or this one would hand over to it and quit.
    let just_updated = updated_from().is_some_and(|pid| {
        updater::wait_for_exit(pid, Duration::from_secs(20));
        true
    });
    let mut builder = tauri::Builder::default();
    // A debug build with its own data can run next to the installed app.
    if test_data_dir().is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_window(app);
        }));
    }
    builder
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                // The window libraries report harmless things all the time.
                .level_for("tao", log::LevelFilter::Error)
                .level_for("wry", log::LevelFilter::Warn)
                .level_for("ureq", log::LevelFilter::Warn)
                .level_for("rustls", log::LevelFilter::Warn)
                // The default is 40 KB, too little to find a problem afterwards.
                .max_file_size(1_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            app.manage(report::Started(started));
            setup(app.handle(), just_updated)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let to_tray = window
                    .state::<AppState>()
                    .settings
                    .lock()
                    .is_ok_and(|s| s.minimize_to_tray);
                if to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::wheel_snapshot,
            commands::wheel_write,
            commands::wheel_command,
            commands::wheel_activate,
            commands::pedals_status,
            commands::pedals_set_config,
            commands::pedals_select,
            commands::pedals_scan,
            commands::pedals_use_found,
            commands::pedals_start_recording,
            commands::pedals_stop_recording,
            commands::pedals_readme,
            commands::load_data,
            commands::save_data,
            commands::get_app_settings,
            commands::set_app_settings,
            commands::set_recenter_hotkey,
            commands::watch_games,
            commands::pick_executable,
            commands::export_json,
            commands::app_info,
            commands::open_app_folder,
            commands::log_ui,
            commands::crash_pending,
            commands::crash_dismiss,
            commands::report_build,
            commands::report_send,
            commands::update_check,
            commands::update_install,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start FFBeast Pit House");
}

/// Debug builds can use a throwaway data directory, for tests and demos.
fn test_data_dir() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        std::env::var_os("PITHOUSE_DATA_DIR").map(PathBuf::from)
    } else {
        None
    }
}

fn setup(app: &AppHandle, just_updated: bool) -> Result<(), Box<dyn std::error::Error>> {
    let test_dir = test_data_dir();
    let data_dir = match test_dir.clone() {
        Some(dir) => dir,
        None => {
            let dir = app.path().app_data_dir()?;
            storage::import_legacy(&app.path().data_dir()?, &dir);
            dir
        }
    };
    let version = app.package_info().version.to_string();
    diagnostics::install_panic_hook(&data_dir, &version);
    log::info!("{}", diagnostics::system_line(&version));
    if just_updated {
        log::info!("started after an update");
    }
    let local_dir = app.path().app_local_data_dir()?;
    std::thread::spawn(move || {
        diagnostics::prune_webview_dumps(&local_dir);
        let staging = local_dir.join("updates");
        match updater::install_dir() {
            Ok(install) if just_updated => updater::clean_up(&install, &staging),
            _ => {
                let _ = std::fs::remove_dir_all(staging);
            }
        }
    });
    let settings: AppSettings = storage::read(&data_dir.join("settings.json")).unwrap_or_default();
    let start_hidden =
        settings.minimize_to_tray && !just_updated && std::env::args().any(|a| a == HIDDEN_ARG);
    let disable_gpu = storage::read::<Value>(&data_dir.join("preferences.json"))
        .and_then(|p| {
            p.pointer("/performance/disableHardwareAcceleration")?
                .as_bool()
        })
        .unwrap_or(false);

    app.manage(AppState {
        data_dir: data_dir.clone(),
        settings: Mutex::new(settings),
        save_lock: Mutex::new(()),
        just_updated,
    });
    spawn_services(app, &data_dir)?;
    create_tray(app)?;

    // Wry's defaults, which setting any argument would otherwise drop.
    let mut args = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection".to_string();
    if disable_gpu {
        args.push_str(" --disable-gpu");
    }
    let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("FFBeast Pit House")
        .inner_size(1200.0, 800.0)
        .min_inner_size(1200.0, 720.0)
        .visible(!start_hidden)
        .additional_browser_args(&args);
    if let Some(dir) = test_dir {
        window = window.data_directory(dir.join("webview"));
    }
    window.build()?;
    Ok(())
}

fn spawn_services(
    app: &AppHandle,
    data_dir: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let (wheel_opener, pedal_opener) = openers();

    let handle = app.clone();
    app.manage(Wheel::spawn(wheel_opener, move |event| {
        let _ = match event {
            WheelEvent::Connected(snapshot) => handle.emit("wheel:connected", snapshot),
            WheelEvent::Disconnected => handle.emit("wheel:disconnected", ()),
            WheelEvent::State(state) => handle.emit("wheel:state", state),
        };
    }));

    let bundled = app.path().resource_dir()?.join("pedals");
    let custom = data_dir.join("pedals");
    let handle = app.clone();
    app.manage(Pedals::spawn(
        pedals::plugin::load_all(&[&bundled, &custom]),
        data_dir.join("pedals.json"),
        pedal_opener,
        move |event| {
            let _ = match event {
                PedalEvent::Connected => handle.emit("pedals:connected", ()),
                PedalEvent::Disconnected => handle.emit("pedals:disconnected", ()),
                PedalEvent::Live(data) => handle.emit("pedals:live", data),
                PedalEvent::Scan(devices) => handle.emit("pedals:scan", devices),
            };
        },
    ));

    let handle = app.clone();
    app.manage(GameWatcher::spawn(move |game| {
        let _ = handle.emit("game:changed", game);
    }));
    Ok(())
}

/// Real devices, or simulated ones in debug builds with `PITHOUSE_SIMULATE`.
fn openers() -> (wheel::Opener, pedals::Opener) {
    #[cfg(debug_assertions)]
    if std::env::var_os("PITHOUSE_SIMULATE").is_some() {
        log::warn!("using simulated devices");
        return (wheel::simulator::opener(), pedals::simulator::opener());
    }
    (wheel::hid_opener(), pedals::usb::opener())
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let title = format!("FFBeast Pit House {}", app.package_info().version);
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "title", &title, false, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "show", "Show", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?,
        ],
    )?;
    let mut tray = TrayIconBuilder::new()
        .tooltip(&title)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                show_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}
