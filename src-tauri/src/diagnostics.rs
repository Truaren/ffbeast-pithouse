//! What is needed to find a problem afterwards: panics written to the log and
//! to a crash file, errors of the UI in the same log, and a few facts about the
//! system at start.

use std::fs;
use std::panic::{self, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

/// Left behind by a panic, so the next start can offer to send a report.
pub const CRASH_FILE: &str = "last-crash.json";
/// A page that throws in a loop must not fill the log, nor push the steps of
/// the user out of it, so errors and steps are counted apart.
const MAX_UI_MESSAGES: usize = 300;
/// WebView2 keeps a dump of every crash of its processes, about 10 MB each.
const KEEP_WEBVIEW_DUMPS: usize = 3;

static CRASH_PATH: OnceLock<PathBuf> = OnceLock::new();
static UI_PROBLEMS: AtomicUsize = AtomicUsize::new(0);
static UI_STEPS: AtomicUsize = AtomicUsize::new(0);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Crash {
    pub version: String,
    /// Seconds since 1970.
    pub time: u64,
    pub thread: String,
    pub message: String,
    pub location: String,
    #[serde(default)]
    pub backtrace: String,
}

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// `2026-12-13 10:04:05 UTC`, without a date library.
pub fn format_time(secs: u64) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    // Howard Hinnant's civil_from_days
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02} {:02}:{:02}:{:02} UTC",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

/// Logs every panic with its thread and place, and keeps the newest one in
/// `data_dir/last-crash.json`. The default hook still runs afterwards.
pub fn install_panic_hook(data_dir: &Path, version: &str) {
    let _ = CRASH_PATH.set(data_dir.join(CRASH_FILE));
    let version = version.to_string();
    let previous = panic::take_hook();
    panic::set_hook(Box::new(move |info| {
        let thread = std::thread::current()
            .name()
            .unwrap_or("unnamed")
            .to_string();
        let message = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| s.to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "unknown panic".into());
        let location = info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_default();
        let backtrace = std::backtrace::Backtrace::force_capture().to_string();
        log::error!("panic in thread '{thread}' at {location}: {message}\n{backtrace}");
        let crash = Crash {
            version: version.clone(),
            time: now_secs(),
            thread,
            message,
            location,
            backtrace,
        };
        if let Some(path) = CRASH_PATH.get() {
            // Never panic inside the panic hook.
            let _ = panic::catch_unwind(AssertUnwindSafe(|| crate::storage::write(path, &crash)));
        }
        previous(info);
    }));
}

/// The crash of an earlier run that the user has not answered yet.
pub fn pending_crash(data_dir: &Path) -> Option<Crash> {
    let path = data_dir.join(CRASH_FILE);
    if !path.exists() {
        return None;
    }
    crate::storage::read(&path)
}

pub fn dismiss_crash(data_dir: &Path) {
    let _ = fs::remove_file(data_dir.join(CRASH_FILE));
}

/// Writes a message of the UI into the app log.
pub fn log_ui(level: &str, message: &str) {
    let counter = if level == "info" {
        &UI_STEPS
    } else {
        &UI_PROBLEMS
    };
    match counter.fetch_add(1, Ordering::Relaxed) {
        n if n < MAX_UI_MESSAGES => {}
        n if n == MAX_UI_MESSAGES => {
            log::warn!(target: "ui", "too many {level} messages, the rest of this run is left out");
            return;
        }
        _ => return,
    }
    let message: String = message.chars().take(4000).collect();
    match level {
        "error" => log::error!(target: "ui", "{message}"),
        "warn" => log::warn!(target: "ui", "{message}"),
        _ => log::info!(target: "ui", "{message}"),
    }
}

/// One line about the machine, for the start of each log.
pub fn system_line(version: &str) -> String {
    let os = sysinfo::System::long_os_version().unwrap_or_else(|_| "unknown OS".into());
    let webview = tauri::webview_version().unwrap_or_else(|e| format!("missing ({e})"));
    format!(
        "FFBeast Pit House {version}{} on {os} ({}), WebView2 {webview}",
        if cfg!(debug_assertions) {
            " (debug)"
        } else {
            ""
        },
        std::env::consts::ARCH,
    )
}

/// Crash dumps of the WebView2 processes, newest first.
pub fn webview_dumps(local_data_dir: &Path) -> Vec<(PathBuf, SystemTime)> {
    let dir = local_data_dir
        .join("EBWebView")
        .join("Crashpad")
        .join("reports");
    let mut dumps: Vec<_> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "dmp"))
        .filter_map(|e| Some((e.path(), e.metadata().ok()?.modified().ok()?)))
        .collect();
    dumps.sort_by_key(|d| std::cmp::Reverse(d.1));
    dumps
}

/// Deletes all but the newest WebView2 crash dumps.
pub fn prune_webview_dumps(local_data_dir: &Path) {
    for (path, _) in webview_dumps(local_data_dir)
        .into_iter()
        .skip(KEEP_WEBVIEW_DUMPS)
    {
        if fs::remove_file(&path).is_ok() {
            log::info!("deleted an old WebView2 crash dump");
        }
    }
}

/// Replaces the user's home folder in text that leaves the machine.
pub fn anonymize(text: &str) -> String {
    let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) else {
        return text.to_string();
    };
    let home = home.to_string_lossy().to_string();
    if home.len() < 4 {
        return text.to_string();
    }
    let mut out = text.to_string();
    for variant in [
        home.clone(),
        home.replace('\\', "/"),
        home.replace('\\', "\\\\"),
    ] {
        out = replace_ignore_case(&out, &variant, "~");
    }
    out
}

fn replace_ignore_case(text: &str, needle: &str, with: &str) -> String {
    let lower = text.to_lowercase();
    let needle_lower = needle.to_lowercase();
    // Lowercasing can change byte lengths outside ASCII; then only exact matches.
    if lower.len() != text.len() || needle_lower.len() != needle.len() {
        return text.replace(needle, with);
    }
    let mut out = String::with_capacity(text.len());
    let mut at = 0;
    while let Some(found) = lower[at..].find(&needle_lower) {
        out.push_str(&text[at..at + found]);
        out.push_str(with);
        at += found + needle.len();
    }
    out.push_str(&text[at..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_time() {
        assert_eq!(format_time(0), "1970-01-01 00:00:00 UTC");
        assert_eq!(format_time(1_796_465_045), "2026-12-05 10:04:05 UTC");
        assert_eq!(format_time(951_782_400), "2000-02-29 00:00:00 UTC");
    }

    #[test]
    fn replaces_ignoring_case() {
        assert_eq!(
            replace_ignore_case(r"x C:\Users\Bob\a and c:\users\bob\b", r"C:\Users\Bob", "~"),
            r"x ~\a and ~\b"
        );
        assert_eq!(replace_ignore_case("nothing", "zzz", "~"), "nothing");
    }

    #[test]
    fn crash_file_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        assert_eq!(pending_crash(tmp.path()), None);
        let crash = Crash {
            version: "5.0.0".into(),
            time: 1,
            thread: "wheel".into(),
            message: "boom".into(),
            location: "a.rs:1".into(),
            backtrace: String::new(),
        };
        crate::storage::write(&tmp.path().join(CRASH_FILE), &crash).unwrap();
        assert_eq!(pending_crash(tmp.path()), Some(crash));
        dismiss_crash(tmp.path());
        assert_eq!(pending_crash(tmp.path()), None);
    }

    #[test]
    fn keeps_only_the_newest_dumps() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("EBWebView/Crashpad/reports");
        fs::create_dir_all(&dir).unwrap();
        for i in 0..5 {
            let file = dir.join(format!("{i}.dmp"));
            fs::write(&file, "x").unwrap();
            let time = SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1000 + i);
            fs::File::options()
                .write(true)
                .open(&file)
                .unwrap()
                .set_modified(time)
                .unwrap();
        }
        fs::write(dir.join("other.txt"), "x").unwrap();
        prune_webview_dumps(tmp.path());
        let left: Vec<_> = webview_dumps(tmp.path())
            .iter()
            .map(|(p, _)| p.file_name().unwrap().to_string_lossy().to_string())
            .collect();
        assert_eq!(left, ["4.dmp", "3.dmp", "2.dmp"]);
        assert!(dir.join("other.txt").exists());
    }
}
