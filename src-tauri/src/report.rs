//! The report that "Send report" attaches: enough about the system, the wheel,
//! the pedals and the recent log to understand a problem without asking back.

use std::fmt::Write as _;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::diagnostics::{self, Crash};
use crate::pedals::Pedals;
use crate::wheel::Wheel;
use crate::AppState;

/// Enough history for a session, small enough for a Discord attachment.
const MAX_LOG_LINES: usize = 1500;
const MAX_LOG_BYTES: usize = 400_000;
/// Discord shows at most 1024 characters per embed field.
const MAX_FIELD: usize = 1000;
/// The community server. `/report` forwards a message with a file to Discord;
/// `/feedback` takes a message only and is used while `/report` is missing.
const SERVER: &str = "https://summer-snowflake-b8f7.trueaaren.workers.dev";
/// Discord allows 6000 characters in all embeds of a message together.
const DISCORD_TOTAL: usize = 5800;
const DISCORD_DESCRIPTION: usize = 4000;

#[derive(Debug, Clone, Serialize)]
pub struct Field {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Report {
    /// Short facts for the message in the channel.
    pub fields: Vec<Field>,
    /// The whole report, attached as a file.
    pub text: String,
    /// Proposed file name.
    pub file_name: String,
}

/// When the app was started, for the uptime in reports.
pub struct Started(pub Instant);

fn field(fields: &mut Vec<Field>, name: &str, value: impl Into<String>) {
    let mut value: String = value.into();
    if value.chars().count() > MAX_FIELD {
        value = value.chars().take(MAX_FIELD - 1).collect::<String>() + "…";
    }
    if value.trim().is_empty() {
        value = "-".into();
    }
    fields.push(Field {
        name: name.into(),
        value,
    });
}

fn pretty(value: &impl Serialize) -> String {
    serde_json::to_string_pretty(value).unwrap_or_else(|e| format!("cannot show: {e}"))
}

/// Builds the report. `context` comes from the UI: page, theme, profiles and
/// preferences without pictures.
pub fn build(app: &AppHandle, message: &str, contact: &str, context: &Value) -> Report {
    let version = app.package_info().version.to_string();
    let state = app.state::<AppState>();
    let mut text = String::new();
    let mut fields = Vec::new();
    let now = diagnostics::now_secs();

    let _ = writeln!(
        text,
        "FFBeast Pit House report, {}",
        diagnostics::format_time(now)
    );
    let _ = writeln!(text, "\n== Message ==\n{}", message.trim());
    if !contact.trim().is_empty() {
        let _ = writeln!(text, "Contact: {}", contact.trim());
    }

    // System
    let system = diagnostics::system_line(&version);
    let uptime = app
        .try_state::<Started>()
        .map(|s| s.0.elapsed().as_secs() / 60)
        .unwrap_or_default();
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_default();
    let ram_gb = sysinfo::System::new().map_or(0, |mut s| {
        s.refresh_memory();
        s.total_memory() / 1_073_741_824
    });
    let _ = writeln!(text, "\n== System ==\n{system}");
    let _ = writeln!(text, "RAM: {ram_gb} GB, app running for {uptime} min");
    let _ = writeln!(text, "Program folder: {}", exe_dir.display());
    let _ = writeln!(text, "Data folder: {}", state.data_dir.display());
    field(&mut fields, "Version", &version);
    field(
        &mut fields,
        "System",
        system.split(" on ").nth(1).unwrap_or(&system),
    );

    // Wheel
    let _ = writeln!(text, "\n== Wheel ==");
    match app.state::<Wheel>().snapshot() {
        Ok(Some(snapshot)) => {
            let v = &snapshot.license.firmware_version;
            let firmware = format!(
                "{}.{}.{} (type {})",
                v.major, v.minor, v.patch, v.release_type
            );
            let id = snapshot
                .license
                .device_id
                .iter()
                .map(|p| format!("{p:08X}"))
                .collect::<Vec<_>>()
                .join("-");
            let _ = writeln!(
                text,
                "Connected, firmware {firmware}, {}, device ID {id}",
                if snapshot.license.is_registered {
                    "PRO"
                } else {
                    "no license"
                }
            );
            let _ = writeln!(text, "{}", pretty(&snapshot.settings));
            let e = &snapshot.settings.effects;
            let h = &snapshot.settings.hardware;
            field(
                &mut fields,
                "Wheel",
                format!(
                    "FW {firmware}{}, {}°, power {}%, effects {}%",
                    if snapshot.license.is_registered {
                        ", PRO"
                    } else {
                        ""
                    },
                    e.motion_range,
                    h.power_limit,
                    e.total_effect_strength
                ),
            );
        }
        Ok(None) => {
            let _ = writeln!(text, "Not connected");
            field(&mut fields, "Wheel", "not connected");
        }
        Err(e) => {
            let _ = writeln!(text, "Cannot be read: {e}");
            field(&mut fields, "Wheel", format!("error: {e}"));
        }
    }

    // Pedals
    let _ = writeln!(text, "\n== Pedals ==");
    match app.state::<Pedals>().status() {
        Ok(status) => {
            let name = status
                .plugins
                .iter()
                .find(|p| p.id == status.active)
                .map_or(status.active.as_str(), |p| p.name.as_str());
            let _ = writeln!(
                text,
                "{name}: {}",
                if status.connected {
                    "connected"
                } else {
                    "not connected"
                }
            );
            let _ = writeln!(text, "Calibration: {}", pretty(&status.config));
            let _ = writeln!(text, "Defaults: {}", pretty(&status.defaults));
            let all: Vec<_> = status.plugins.iter().map(|p| p.name.as_str()).collect();
            let _ = writeln!(text, "Definitions: {}", all.join(", "));
            field(
                &mut fields,
                "Pedals",
                format!(
                    "{name}, {}",
                    if status.connected {
                        "connected"
                    } else {
                        "not connected"
                    }
                ),
            );
        }
        Err(e) => {
            let _ = writeln!(text, "Cannot be read: {e}");
        }
    }

    // Controllers
    let _ = writeln!(text, "\n== Game controllers ==");
    let controllers = controllers();
    if controllers.is_empty() {
        let _ = writeln!(text, "none found");
    }
    for c in &controllers {
        let _ = writeln!(text, "{c}");
    }
    field(&mut fields, "Controllers", controllers.len().to_string());

    // App state from the UI
    let _ = writeln!(text, "\n== App ==\n{}", pretty(context));

    // Problems
    let _ = writeln!(text, "\n== Problems ==");
    let crash = diagnostics::pending_crash(&state.data_dir);
    match &crash {
        Some(c) => {
            let _ = writeln!(text, "{}", describe_crash(c));
            field(
                &mut fields,
                "Crash",
                format!("{} in '{}' at {}", c.message, c.thread, c.location),
            );
        }
        None => {
            let _ = writeln!(text, "No crash of the app is recorded.");
        }
    }
    if let Ok(local) = app.path().app_local_data_dir() {
        let dumps = diagnostics::webview_dumps(&local);
        if let Some((_, newest)) = dumps.first() {
            let secs = newest
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_secs());
            let line = format!(
                "{} crash dump(s) of WebView2, newest {}",
                dumps.len(),
                diagnostics::format_time(secs)
            );
            let _ = writeln!(text, "{line}");
            field(&mut fields, "WebView2", line);
        }
    }
    if let Some(old) = legacy_install() {
        let _ = writeln!(text, "Version 4.x is still installed in {}", old.display());
        field(&mut fields, "Old version", "4.x is still installed");
    }

    // Log
    let _ = writeln!(text, "\n== Log ==");
    match app.path().app_log_dir() {
        Ok(dir) => text.push_str(&log_tail(&dir)),
        Err(e) => {
            let _ = writeln!(text, "no log folder: {e}");
        }
    }

    let stamp = diagnostics::format_time(now)
        .replace([':', ' '], "-")
        .replace("-UTC", "");
    Report {
        fields,
        text: diagnostics::anonymize(&text),
        file_name: format!("pithouse-report-{version}-{stamp}.txt"),
    }
}

fn cut(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    text.chars().take(max.saturating_sub(1)).collect::<String>() + "…"
}

/// The message in the channel. The report itself goes along as a file.
pub fn embed(
    report: Option<&Report>,
    message: &str,
    contact: &str,
    crash: bool,
    version: &str,
) -> Value {
    let fields: Vec<Value> = match report {
        Some(r) => r
            .fields
            .iter()
            .map(|f| serde_json::json!({ "name": f.name, "value": f.value, "inline": true }))
            .collect(),
        None => vec![serde_json::json!({ "name": "Version", "value": version, "inline": true })],
    };
    let message = message.trim();
    serde_json::json!({
        "title": if crash { "Crash report" } else { "Problem report" },
        "description": cut(if message.is_empty() { "(no message)" } else { message }, 3000),
        "color": if crash { 0xEF4444 } else { 0x3B82F6 },
        "author": { "name": cut(if contact.trim().is_empty() { "Anonymous" } else { contact.trim() }, 200) },
        "fields": fields,
    })
}

fn embed_size(embed: &Value) -> usize {
    let s = |v: &Value| v.as_str().map_or(0, |s| s.chars().count());
    s(&embed["title"])
        + s(&embed["description"])
        + s(&embed["author"]["name"])
        + embed["fields"].as_array().map_or(0, |f| {
            f.iter().map(|f| s(&f["name"]) + s(&f["value"])).sum()
        })
}

/// For `/feedback`, which cannot take a file: the message with shorter fields,
/// and as much of the end of the report as Discord allows.
pub fn fallback_embeds(mut main: Value, text: Option<&str>) -> Value {
    if let Some(fields) = main["fields"].as_array_mut() {
        for f in fields {
            let short = cut(f["value"].as_str().unwrap_or(""), 200);
            f["value"] = Value::String(short);
        }
    }
    let Some(text) = text else {
        return Value::Array(vec![main]);
    };
    let title = "End of the report (the server could not take the file)";
    let room = DISCORD_TOTAL
        .saturating_sub(embed_size(&main) + title.len() + 8)
        .min(DISCORD_DESCRIPTION);
    let chars: Vec<char> = text.chars().collect();
    let mut tail: String = chars[chars.len().saturating_sub(room)..].iter().collect();
    // Start at a whole line, and keep the code block closed.
    if let Some(at) = tail.find('\n') {
        if tail.len() < text.len() {
            tail = tail[at + 1..].to_string();
        }
    }
    let tail = tail.replace("```", "'''");
    let log = serde_json::json!({
        "title": title,
        "description": format!("```\n{tail}\n```"),
        "color": 0x6B7280,
    });
    Value::Array(vec![main, log])
}

fn multipart(boundary: &str, payload: &Value, file_name: &str, text: &str) -> Vec<u8> {
    let mut body = Vec::with_capacity(text.len() + 4096);
    let _ = write!(
        Bytes(&mut body),
        "--{boundary}\r\nContent-Disposition: form-data; name=\"payload_json\"\r\n\
         Content-Type: application/json\r\n\r\n{payload}\r\n\
         --{boundary}\r\nContent-Disposition: form-data; name=\"files[0]\"; filename=\"{file_name}\"\r\n\
         Content-Type: text/plain; charset=utf-8\r\n\r\n"
    );
    body.extend_from_slice(text.as_bytes());
    let _ = write!(Bytes(&mut body), "\r\n--{boundary}--\r\n");
    body
}

/// `fmt::Write` into a byte buffer.
struct Bytes<'a>(&'a mut Vec<u8>);

impl std::fmt::Write for Bytes<'_> {
    fn write_str(&mut self, s: &str) -> std::fmt::Result {
        self.0.extend_from_slice(s.as_bytes());
        Ok(())
    }
}

/// Sends a report to the developers' Discord channel.
pub fn send(report: Option<&Report>, embed: Value) -> Result<(), String> {
    let agent = crate::updater::agent(std::time::Duration::from_secs(30));
    let failed = |e: ureq::Error| match e {
        ureq::Error::Status(code, _) => format!("The server answered {code}"),
        ureq::Error::Transport(t) => format!("No connection to the server: {t}"),
    };
    if let Some(report) = report {
        let boundary = format!("pithouse{:x}", diagnostics::now_secs() ^ 0x5DEE_CE66);
        let payload = serde_json::json!({ "embeds": [embed] });
        let body = multipart(&boundary, &payload, &report.file_name, &report.text);
        match agent
            .post(&format!("{SERVER}/report"))
            .set(
                "Content-Type",
                &format!("multipart/form-data; boundary={boundary}"),
            )
            .send_bytes(&body)
        {
            Ok(_) => return Ok(()),
            // An older server without `/report`: send what fits as a message.
            Err(ureq::Error::Status(404 | 405 | 501, _)) => {
                log::warn!("the server cannot take report files yet");
            }
            Err(e) => return Err(failed(e)),
        }
    }
    let embeds = fallback_embeds(embed, report.map(|r| r.text.as_str()));
    agent
        .post(&format!("{SERVER}/feedback"))
        .set("Content-Type", "application/json")
        .send_string(&serde_json::json!({ "embeds": embeds }).to_string())
        .map(|_| ())
        .map_err(failed)
}

pub fn describe_crash(c: &Crash) -> String {
    format!(
        "Crash of {} at {}: thread '{}' panicked at {}: {}\n{}",
        c.version,
        diagnostics::format_time(c.time),
        c.thread,
        c.location,
        c.message,
        c.backtrace
            .lines()
            // Frames of the standard library and of the hook say nothing.
            .filter(|l| !l.contains("/rustc/") && !l.contains("\\rustc\\"))
            .take(60)
            .collect::<Vec<_>>()
            .join("\n")
    )
}

/// The newest lines of all log files, oldest first.
fn log_tail(dir: &Path) -> String {
    let mut files: Vec<(PathBuf, std::time::SystemTime)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "log"))
        .filter_map(|e| Some((e.path(), e.metadata().ok()?.modified().ok()?)))
        .collect();
    files.sort_by_key(|f| std::cmp::Reverse(f.1));

    let mut lines: Vec<String> = Vec::new();
    let mut bytes = 0;
    'files: for (path, _) in files {
        let Ok(content) = fs::read(&path) else {
            continue;
        };
        let content = String::from_utf8_lossy(&content);
        for line in content.lines().rev() {
            if lines.len() >= MAX_LOG_LINES || bytes + line.len() > MAX_LOG_BYTES {
                break 'files;
            }
            bytes += line.len() + 1;
            lines.push(line.to_string());
        }
    }
    if lines.is_empty() {
        return "empty\n".into();
    }
    lines.reverse();
    lines.join("\n") + "\n"
}

/// Game controllers and FFBeast interfaces, one line each.
fn controllers() -> Vec<String> {
    let Ok(api) = hidapi::HidApi::new() else {
        return vec!["USB cannot be listed".into()];
    };
    let mut out: Vec<String> = api
        .device_list()
        .filter(|d| {
            matches!(
                (d.usage_page(), d.usage()),
                (0x01, 0x04 | 0x05 | 0x08) | (0x02, _)
            ) || d.vendor_id() == crate::wheel::protocol::VID
        })
        .map(|d| {
            format!(
                "{:04X}:{:04X} usage {:04X}:{:04X} interface {} \"{}\"",
                d.vendor_id(),
                d.product_id(),
                d.usage_page(),
                d.usage(),
                d.interface_number(),
                d.product_string().unwrap_or_default().trim()
            )
        })
        .collect();
    out.sort();
    out.dedup();
    out
}

/// The Electron app (4.x and older), which installed itself here.
fn legacy_install() -> Option<PathBuf> {
    let local = std::env::var_os("LOCALAPPDATA")?;
    let dir = Path::new(&local).join("Programs").join("ffbeast-pit-house");
    dir.exists().then_some(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn log_tail_takes_the_newest_lines_in_order() {
        let tmp = tempfile::tempdir().unwrap();
        let old = tmp.path().join("old.log");
        let new = tmp.path().join("new.log");
        fs::write(&old, "a\nb\n").unwrap();
        fs::write(&new, "c\nd\n").unwrap();
        let earlier = std::time::SystemTime::now() - std::time::Duration::from_secs(60);
        fs::File::options()
            .write(true)
            .open(&old)
            .unwrap()
            .set_modified(earlier)
            .unwrap();
        fs::write(tmp.path().join("x.txt"), "ignored").unwrap();
        assert_eq!(log_tail(tmp.path()), "a\nb\nc\nd\n");
        assert_eq!(log_tail(&tmp.path().join("missing")), "empty\n");
    }

    fn sample() -> Report {
        let mut fields = Vec::new();
        field(&mut fields, "Version", "5.0.0");
        field(&mut fields, "Wheel", "x".repeat(900));
        Report {
            fields,
            text: (0..5000).map(|i| format!("line {i}\n")).collect(),
            file_name: "r.txt".into(),
        }
    }

    #[test]
    fn fallback_fits_into_one_discord_message() {
        let report = sample();
        let main = embed(Some(&report), &"m".repeat(5000), "", true, "5.0.0");
        assert_eq!(main["title"], "Crash report");
        assert_eq!(main["description"].as_str().unwrap().chars().count(), 3000);
        let embeds = fallback_embeds(main, Some(&report.text));
        let embeds = embeds.as_array().unwrap();
        let total: usize = embeds.iter().map(embed_size).sum();
        assert!(total <= 6000, "{total}");
        let log = embeds[1]["description"].as_str().unwrap();
        assert!(log.starts_with("```\nline "), "starts at a whole line");
        assert!(log.ends_with("line 4999\n\n```"));
        assert!(
            embeds[0]["fields"][1]["value"]
                .as_str()
                .unwrap()
                .chars()
                .count()
                <= 200
        );
    }

    #[test]
    fn message_without_report() {
        let main = embed(None, "  hi ", " Bob ", false, "5.0.0");
        assert_eq!(main["description"], "hi");
        assert_eq!(main["author"]["name"], "Bob");
        assert_eq!(main["fields"][0]["value"], "5.0.0");
        assert_eq!(fallback_embeds(main, None).as_array().unwrap().len(), 1);
    }

    #[test]
    fn multipart_body() {
        let body = multipart("B", &serde_json::json!({"a": 1}), "r.txt", "hello");
        let body = String::from_utf8(body).unwrap();
        assert!(body.starts_with("--B\r\nContent-Disposition: form-data; name=\"payload_json\""));
        assert!(body.contains("{\"a\":1}\r\n--B\r\n"));
        assert!(body.contains("filename=\"r.txt\""));
        assert!(body.ends_with("\r\n\r\nhello\r\n--B--\r\n"));
    }

    #[test]
    fn long_fields_are_cut() {
        let mut fields = Vec::new();
        field(&mut fields, "a", "x".repeat(5000));
        field(&mut fields, "b", "  ");
        assert_eq!(fields[0].value.chars().count(), MAX_FIELD);
        assert_eq!(fields[1].value, "-");
    }
}
