//! Updates from GitHub releases: download the zip of a release, unpack it,
//! swap the files of the program folder, start the new version and quit.
//!
//! Windows cannot overwrite a running .exe but can rename it. So every file
//! that the update replaces is renamed to `*.old-update` first, the new files
//! are copied in, and the new version deletes the old files when it starts.
//! If anything fails on the way, the renamed files are put back.

use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const RELEASES: &str = "https://api.github.com/repos/Truaren/ffbeast-pithouse/releases";
/// Passed to the new version with the process ID of the old one.
pub const UPDATED_FROM_ARG: &str = "--updated-from";
const OLD_SUFFIX: &str = ".old-update";
/// A release zip of 5.x is about 15 MB; anything far larger is not ours.
const MAX_DOWNLOAD: u64 = 300 * 1024 * 1024;
const MAX_UNPACKED: u64 = 600 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Release {
    pub version: String,
    pub notes: String,
    pub url: String,
    pub newer: bool,
    /// From the Preview channel: not released yet.
    pub prerelease: bool,
    /// `None` if the release has no zip, so it can only be installed by hand.
    pub zip: Option<Asset>,
    /// Why this copy cannot update itself, if it cannot.
    pub cannot_install: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub name: String,
    pub size: u64,
    pub url: String,
    /// `sha256:<hex>`, which GitHub computes for every upload.
    pub digest: Option<String>,
}

#[derive(Deserialize)]
struct GithubAsset {
    name: String,
    size: u64,
    browser_download_url: String,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    body: Option<String>,
    html_url: String,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

/// HTTPS through the TLS of Windows, which keeps the program small and uses the
/// certificates and proxy trust that Windows already has.
pub fn agent(timeout: Duration) -> ureq::Agent {
    let mut builder = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout_read(timeout)
        .timeout_write(timeout)
        .user_agent(&format!("FFBeast-Pit-House/{}", env!("CARGO_PKG_VERSION")));
    match native_tls::TlsConnector::new() {
        Ok(tls) => builder = builder.tls_connector(std::sync::Arc::new(tls)),
        Err(e) => log::error!("TLS is not available: {e}"),
    }
    builder.build()
}

/// A version like `v5.0.1` or `5.0.0-beta.2`. Build metadata after `+` is
/// ignored, as in semver.
#[derive(Debug, PartialEq, Eq)]
pub struct Version {
    core: [u64; 3],
    /// Empty for a release; it sorts after all of its pre-releases.
    pre: Vec<String>,
}

impl Version {
    pub fn parse(v: &str) -> Self {
        let v = v.trim().trim_start_matches(['v', 'V']);
        let v = v.split('+').next().unwrap_or("");
        let (core, pre) = v.split_once('-').unwrap_or((v, ""));
        let mut parts = core.split('.').map(|p| p.parse().unwrap_or(0));
        Self {
            core: std::array::from_fn(|_| parts.next().unwrap_or(0)),
            pre: pre
                .split('.')
                .filter(|p| !p.is_empty())
                .map(str::to_string)
                .collect(),
        }
    }
}

impl Ord for Version {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        use std::cmp::Ordering;
        self.core
            .cmp(&other.core)
            .then_with(|| match (self.pre.is_empty(), other.pre.is_empty()) {
                (true, true) => Ordering::Equal,
                (true, false) => Ordering::Greater,
                (false, true) => Ordering::Less,
                (false, false) => {
                    for (a, b) in self.pre.iter().zip(&other.pre) {
                        let order = match (a.parse::<u64>(), b.parse::<u64>()) {
                            (Ok(x), Ok(y)) => x.cmp(&y),
                            (Ok(_), Err(_)) => Ordering::Less,
                            (Err(_), Ok(_)) => Ordering::Greater,
                            (Err(_), Err(_)) => a.cmp(b),
                        };
                        if order != Ordering::Equal {
                            return order;
                        }
                    }
                    self.pre.len().cmp(&other.pre.len())
                }
            })
    }
}

impl PartialOrd for Version {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    Version::parse(latest) > Version::parse(current)
}

/// The program folder, if this copy can replace its own files.
pub fn install_dir() -> Result<PathBuf, String> {
    if cfg!(debug_assertions) && std::env::var_os("PITHOUSE_UPDATE_TEST").is_none() {
        return Err("Development builds do not update themselves".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe
        .parent()
        .ok_or("The program folder is unknown")?
        .to_path_buf();
    let probe = dir.join(".pithouse-write-test");
    fs::write(&probe, b"x").map_err(|_| {
        format!(
            "The program folder {} is not writable. Install the update by hand",
            dir.display()
        )
    })?;
    let _ = fs::remove_file(probe);
    Ok(dir)
}

/// The newest release; with `prereleases`, test versions count too.
pub fn check(current: &str, prereleases: bool) -> Result<Release, String> {
    // `/latest` never returns a pre-release, so test versions need the list.
    let url = if prereleases {
        format!("{RELEASES}?per_page=30")
    } else {
        format!("{RELEASES}/latest")
    };
    let response = agent(Duration::from_secs(20))
        .get(&url)
        .set("Accept", "application/vnd.github+json")
        .call()
        .map_err(|e| match e {
            ureq::Error::Status(403 | 429, _) => {
                "GitHub refused for now, too many checks. Try again later".to_string()
            }
            ureq::Error::Status(code, _) => format!("GitHub answered {code}"),
            ureq::Error::Transport(t) => format!("No connection to GitHub: {t}"),
        })?;
    let release: GithubRelease = if prereleases {
        let all: Vec<GithubRelease> =
            serde_json::from_reader(response.into_reader()).map_err(|e| e.to_string())?;
        newest(all).ok_or("There are no releases yet")?
    } else {
        serde_json::from_reader(response.into_reader()).map_err(|e| e.to_string())?
    };
    let zip = release
        .assets
        .into_iter()
        .find(|a| a.name.to_lowercase().ends_with(".zip"))
        .map(|a| Asset {
            name: a.name,
            size: a.size,
            url: a.browser_download_url,
            digest: a.digest,
        });
    let cannot_install = if zip.is_none() {
        Some("This release has no zip to install from".to_string())
    } else {
        install_dir().err()
    };
    Ok(Release {
        newer: is_newer(&release.tag_name, current),
        prerelease: release.prerelease,
        version: release.tag_name,
        notes: release.body.unwrap_or_default(),
        url: release.html_url,
        zip,
        cannot_install,
    })
}

fn newest(all: Vec<GithubRelease>) -> Option<GithubRelease> {
    all.into_iter()
        .filter(|r| !r.draft)
        .max_by(|a, b| Version::parse(&a.tag_name).cmp(&Version::parse(&b.tag_name)))
}

/// Downloads `asset` into `dir`, reporting `(received, total)` now and then,
/// and checks its size and checksum.
pub fn download(asset: &Asset, dir: &Path, progress: impl Fn(u64, u64)) -> Result<PathBuf, String> {
    if asset.size > MAX_DOWNLOAD {
        return Err("The update is unexpectedly large".into());
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let target = dir.join("update.zip");
    let response = agent(Duration::from_secs(60))
        .get(&asset.url)
        .call()
        .map_err(|e| format!("Download failed: {e}"))?;
    let mut reader = response.into_reader().take(MAX_DOWNLOAD + 1);
    let mut file = fs::File::create(&target).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    let mut received = 0u64;
    let mut reported = Instant::now();
    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("Download failed: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        received += n as u64;
        if reported.elapsed() >= Duration::from_millis(100) {
            reported = Instant::now();
            progress(received, asset.size);
        }
    }
    file.sync_all().map_err(|e| e.to_string())?;
    progress(received, asset.size);
    if received != asset.size {
        return Err(format!(
            "The download is incomplete: {received} of {} bytes",
            asset.size
        ));
    }
    if let Some(expected) = asset
        .digest
        .as_deref()
        .and_then(|d| d.strip_prefix("sha256:"))
    {
        let actual: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if !actual.eq_ignore_ascii_case(expected) {
            return Err("The download is damaged: its checksum does not match".into());
        }
    }
    Ok(target)
}

/// Unpacks `zip` into a new folder `into`. If everything sits in one top folder,
/// that folder is the program folder.
pub fn unpack(zip: &Path, into: &Path) -> Result<PathBuf, String> {
    let _ = fs::remove_dir_all(into);
    fs::create_dir_all(into).map_err(|e| e.to_string())?;
    let file = fs::File::open(zip).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Not a valid zip: {e}"))?;
    let mut total = 0u64;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        // Rejects absolute paths and `..`.
        let Some(relative) = entry.enclosed_name() else {
            return Err(format!("The zip contains an unsafe path: {}", entry.name()));
        };
        let out = into.join(relative);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        total += entry.size();
        if total > MAX_UNPACKED {
            return Err("The update is unexpectedly large".into());
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut target = fs::File::create(&out).map_err(|e| e.to_string())?;
        io::copy(&mut entry, &mut target).map_err(|e| e.to_string())?;
    }
    let mut top = fs::read_dir(into)
        .map_err(|e| e.to_string())?
        .flatten()
        .collect::<Vec<_>>();
    if top.len() == 1 && top[0].path().is_dir() {
        return Ok(top.remove(0).path());
    }
    Ok(into.to_path_buf())
}

/// Finds the program in an unpacked update: a file with the name of the
/// running one, or the only other .exe.
pub fn find_exe(root: &Path, exe_name: &str) -> Result<PathBuf, String> {
    let same = root.join(exe_name);
    if same.is_file() {
        return Ok(same);
    }
    let exes: Vec<PathBuf> = fs::read_dir(root)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            name.ends_with(".exe") && !name.starts_with("uninstall")
        })
        .collect();
    match exes.as_slice() {
        [one] => Ok(one.clone()),
        [] => Err("The update contains no program".into()),
        _ => Err("The update contains several programs".into()),
    }
}

fn files_in(root: &Path) -> io::Result<Vec<PathBuf>> {
    let mut out = Vec::new();
    let mut dirs = vec![root.to_path_buf()];
    while let Some(dir) = dirs.pop() {
        for entry in fs::read_dir(&dir)? {
            let path = entry?.path();
            if path.is_dir() {
                dirs.push(path);
            } else {
                out.push(
                    path.strip_prefix(root)
                        .map_err(io::Error::other)?
                        .to_path_buf(),
                );
            }
        }
    }
    out.sort();
    Ok(out)
}

fn old_name(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(OLD_SUFFIX);
    PathBuf::from(name)
}

/// Copies the files of `staged` over `install`. The program is installed under
/// `exe_name`, whatever it is called in the update. On failure, `install` is
/// left as it was.
pub fn swap(staged: &Path, install: &Path, exe_name: &str) -> Result<(), String> {
    let staged_exe = find_exe(staged, exe_name)?;
    let staged_exe = staged_exe
        .strip_prefix(staged)
        .map_err(|e| e.to_string())?
        .to_path_buf();
    let files = files_in(staged).map_err(|e| e.to_string())?;

    // Every step that happened, to undo it.
    let mut renamed: Vec<PathBuf> = Vec::new();
    let mut added: Vec<PathBuf> = Vec::new();
    let result = (|| -> io::Result<()> {
        for relative in &files {
            let destination = if *relative == staged_exe {
                install.join(exe_name)
            } else {
                install.join(relative)
            };
            if destination.exists() {
                let old = old_name(&destination);
                // Left over from an earlier update that was not cleaned up.
                let _ = fs::remove_file(&old);
                fs::rename(&destination, &old)?;
                renamed.push(destination.clone());
            } else if let Some(parent) = destination.parent() {
                fs::create_dir_all(parent)?;
            }
            added.push(destination.clone());
            fs::copy(staged.join(relative), &destination)?;
        }
        Ok(())
    })();

    if let Err(e) = result {
        for path in added.iter().rev() {
            let _ = fs::remove_file(path);
        }
        for path in renamed.iter().rev() {
            let _ = fs::rename(old_name(path), path);
        }
        return Err(format!("The update could not be installed: {e}"));
    }
    Ok(())
}

/// Deletes what an update left behind: replaced files and the download.
pub fn clean_up(install: &Path, staging: &Path) {
    if let Ok(files) = files_in(install) {
        for relative in files {
            if relative.to_string_lossy().ends_with(OLD_SUFFIX) {
                let _ = fs::remove_file(install.join(relative));
            }
        }
    }
    let _ = fs::remove_dir_all(staging);
}

/// Waits until the old version has quit, at most `limit`.
pub fn wait_for_exit(pid: u32, limit: Duration) {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let Ok(mut system) = System::new() else {
        std::thread::sleep(Duration::from_secs(2));
        return;
    };
    let pid = Pid::from_u32(pid);
    let until = Instant::now() + limit;
    while Instant::now() < until {
        system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&[pid]),
            true,
            ProcessRefreshKind::nothing(),
        );
        if system.process(pid).is_none() {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    log::warn!("the old version did not quit in time");
}

/// Starts the installed program, which waits for this process to quit.
pub fn restart(install: &Path, exe_name: &str) -> Result<(), String> {
    let mut command = std::process::Command::new(install.join(exe_name));
    command
        .arg(UPDATED_FROM_ARG)
        .arg(std::process::id().to_string())
        .current_dir(install);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("The new version could not be started: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(is_newer("v5.0.1", "5.0.0"));
        assert!(is_newer("v5.0.0", "5.0.0-beta.9"));
        assert!(is_newer("v5.0.0-beta.10", "5.0.0-beta.9"));
        assert!(is_newer("v5.0.0-beta.1", "5.0.0-alpha.3"));
        assert!(is_newer("v5.0.0-rc.1", "5.0.0-beta.1"));
        assert!(is_newer("v5.0.0-beta.1.1", "5.0.0-beta.1"));
        assert!(!is_newer("v5.0.0-beta.2", "5.0.0"));
        assert!(!is_newer("v5.0.0+build.7", "5.0.0"));
        assert!(is_newer("v5.1", "5.0.9"));
        assert!(!is_newer("v5.0.0", "5.0.0"));
        assert!(!is_newer("v4.2.0", "5.0.0"));
        assert!(!is_newer("garbage", "5.0.0"));
    }

    /// Serves `body` once on localhost, claiming `length` bytes.
    fn serve_once(body: &'static [u8], length: usize) -> String {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/update.zip", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0u8; 2048];
            let _ = stream.read(&mut request);
            let head =
                format!("HTTP/1.1 200 OK\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n");
            let _ = stream.write_all(head.as_bytes());
            let _ = stream.write_all(body);
        });
        url
    }

    fn sha256(data: &[u8]) -> String {
        Sha256::digest(data)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    #[test]
    fn downloads_and_checks_the_checksum() {
        const BODY: &[u8] = b"zip content";
        let tmp = tempfile::tempdir().unwrap();
        let asset = |url: String, digest: String| Asset {
            name: "u.zip".into(),
            size: BODY.len() as u64,
            url,
            digest: Some(digest),
        };
        let seen = std::sync::Mutex::new(Vec::new());
        let ok = asset(
            serve_once(BODY, BODY.len()),
            format!("sha256:{}", sha256(BODY)),
        );
        let file = download(&ok, tmp.path(), |r, t| seen.lock().unwrap().push((r, t))).unwrap();
        assert_eq!(fs::read(file).unwrap(), BODY);
        assert_eq!(seen.lock().unwrap().last(), Some(&(11, 11)));

        let damaged = asset(
            serve_once(BODY, BODY.len()),
            format!("sha256:{}", sha256(b"other")),
        );
        let error = download(&damaged, tmp.path(), |_, _| {}).unwrap_err();
        assert!(error.contains("checksum"), "{error}");

        // The server promises more than it sends.
        let mut short = asset(serve_once(BODY, BODY.len()), String::new());
        short.digest = None;
        short.size = 50;
        assert!(download(&short, tmp.path(), |_, _| {}).is_err());
    }

    #[test]
    fn waits_until_the_old_version_has_quit() {
        let mut child = std::process::Command::new("ping")
            .args(["-n", "2", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let started = Instant::now();
        wait_for_exit(child.id(), Duration::from_secs(10));
        let waited = started.elapsed();
        assert!(
            waited >= Duration::from_millis(500),
            "returned too early: {waited:?}"
        );
        assert!(
            waited < Duration::from_secs(8),
            "did not notice the exit: {waited:?}"
        );
        // A process that is already gone does not keep it waiting.
        let started = Instant::now();
        wait_for_exit(child.id(), Duration::from_secs(10));
        assert!(started.elapsed() < Duration::from_secs(2));
        let _ = child.wait();
    }

    #[cfg(windows)]
    #[test]
    fn starts_the_installed_program() {
        let tmp = tempfile::tempdir().unwrap();
        let system = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        fs::copy(
            Path::new(&system).join(r"System32\where.exe"),
            tmp.path().join("app.exe"),
        )
        .unwrap();
        restart(tmp.path(), "app.exe").unwrap();
        assert!(restart(tmp.path(), "missing.exe").is_err());
    }

    /// The whole update from the real Preview release, into a test folder:
    /// `cargo test -- --ignored --nocapture real_update`
    #[test]
    #[ignore = "needs the internet and a published pre-release"]
    fn real_update_from_github() {
        // An older test version finds the newest pre-release on Preview.
        let release = check("5.0.0-beta.0", true).unwrap();
        println!(
            "offered: {} (prerelease {})",
            release.version, release.prerelease
        );
        assert!(release.newer && release.prerelease);
        let zip = release.zip.clone().expect("the release has a zip");
        assert!(zip
            .digest
            .as_deref()
            .is_some_and(|d| d.starts_with("sha256:")));

        let tmp = tempfile::tempdir().unwrap();
        let install = tmp.path().join("FFBeast Pit House");
        write(&install.join("ffbeast-pit-house.exe"), "old version");
        write(&install.join("uninstall.exe"), "uninstaller");
        let file = download(&zip, &tmp.path().join("updates"), |_, _| {}).unwrap();
        let staged = unpack(&file, &tmp.path().join("updates/files")).unwrap();
        swap(&staged, &install, "ffbeast-pit-house.exe").unwrap();
        let exe = fs::read(install.join("ffbeast-pit-house.exe")).unwrap();
        assert_eq!(&exe[..2], b"MZ", "a Windows program");
        assert!(exe.len() > 5_000_000);
        assert!(install
            .join("pedals/FEEL-VR Pedals Lite/pedal.json")
            .is_file());
        assert_eq!(
            fs::read_to_string(install.join("uninstall.exe")).unwrap(),
            "uninstaller"
        );
        clean_up(&install, &tmp.path().join("updates"));
        assert!(!install.join("ffbeast-pit-house.exe.old-update").exists());
        println!("installed {} bytes from {}", exe.len(), zip.name);

        // The same version is up to date, and Stable never offers 4.x to it.
        let current = release.version.trim_start_matches('v');
        assert!(!check(current, true).unwrap().newer);
        let stable = check(current, false).unwrap();
        println!(
            "stable channel offers {}, newer: {}",
            stable.version, stable.newer
        );
        assert!(!stable.newer);
    }

    /// Asks GitHub for real: `cargo test -- --ignored real_github`
    #[test]
    #[ignore = "needs the internet"]
    fn real_github() {
        let stable = check("5.0.0", false).unwrap();
        let any = check("5.0.0", true).unwrap();
        println!(
            "{stable:?}
{any:?}"
        );
        assert!(stable.zip.is_some());
        assert!(Version::parse(&any.version) >= Version::parse(&stable.version));
    }

    #[test]
    fn newest_of_a_list_skips_drafts() {
        let release = |tag: &str, draft: bool| GithubRelease {
            tag_name: tag.into(),
            draft,
            prerelease: tag.contains('-'),
            body: None,
            html_url: String::new(),
            assets: Vec::new(),
        };
        let all = vec![
            release("v4.2.0", false),
            release("v5.0.0-beta.10", false),
            release("v5.0.0-beta.9", false),
            release("v5.0.0", true),
        ];
        assert_eq!(newest(all).unwrap().tag_name, "v5.0.0-beta.10");
        assert!(newest(Vec::new()).is_none());
    }

    fn write(path: &Path, text: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn make_zip(path: &Path, entries: &[(&str, &str)]) {
        let mut zip = zip::ZipWriter::new(fs::File::create(path).unwrap());
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        for (name, content) in entries {
            zip.start_file(*name, options).unwrap();
            zip.write_all(content.as_bytes()).unwrap();
        }
        zip.finish().unwrap();
    }

    #[test]
    fn unpacks_and_installs_over_the_old_version() {
        let tmp = tempfile::tempdir().unwrap();
        let install = tmp.path().join("FFBeast Pit House");
        write(&install.join("ffbeast-pit-house.exe"), "old exe");
        write(&install.join("uninstall.exe"), "uninstaller");
        write(&install.join("pedals/Moza Pedals/pedal.json"), "old moza");

        let zip = tmp.path().join("update.zip");
        make_zip(
            &zip,
            &[
                ("FFBeast Pit House 5.0.1/ffbeast-pit-house.exe", "new exe"),
                (
                    "FFBeast Pit House 5.0.1/pedals/Moza Pedals/pedal.json",
                    "new moza",
                ),
                (
                    "FFBeast Pit House 5.0.1/pedals/New Pedals/pedal.json",
                    "new",
                ),
            ],
        );
        let staged = unpack(&zip, &tmp.path().join("staging")).unwrap();
        assert!(staged.ends_with("FFBeast Pit House 5.0.1"));

        swap(&staged, &install, "ffbeast-pit-house.exe").unwrap();
        let read = |p: &str| fs::read_to_string(install.join(p)).unwrap();
        assert_eq!(read("ffbeast-pit-house.exe"), "new exe");
        assert_eq!(read("ffbeast-pit-house.exe.old-update"), "old exe");
        assert_eq!(read("pedals/Moza Pedals/pedal.json"), "new moza");
        assert_eq!(read("pedals/New Pedals/pedal.json"), "new");
        assert_eq!(read("uninstall.exe"), "uninstaller");

        clean_up(&install, &tmp.path().join("staging"));
        assert!(!install.join("ffbeast-pit-house.exe.old-update").exists());
        assert!(!install
            .join("pedals/Moza Pedals/pedal.json.old-update")
            .exists());
        assert!(!tmp.path().join("staging").exists());
        assert_eq!(read("ffbeast-pit-house.exe"), "new exe");
    }

    #[test]
    fn a_renamed_program_gets_the_installed_name() {
        let tmp = tempfile::tempdir().unwrap();
        let install = tmp.path().join("app");
        write(&install.join("FFBeast Pit House.exe"), "old");
        let staged = tmp.path().join("staged");
        write(&staged.join("ffbeast-pit-house.exe"), "new");
        swap(&staged, &install, "FFBeast Pit House.exe").unwrap();
        assert_eq!(
            fs::read_to_string(install.join("FFBeast Pit House.exe")).unwrap(),
            "new"
        );
        assert!(!install.join("ffbeast-pit-house.exe").exists());
    }

    #[test]
    fn a_failed_swap_restores_everything() {
        let tmp = tempfile::tempdir().unwrap();
        let install = tmp.path().join("app");
        write(&install.join("app.exe"), "old exe");
        write(&install.join("a.txt"), "old a");
        let staged = tmp.path().join("staged");
        write(&staged.join("app.exe"), "new exe");
        write(&staged.join("a.txt"), "new a");
        // A file where the update needs a folder makes the last step fail.
        write(&staged.join("c/d.txt"), "new d");
        write(&install.join("c"), "a file");

        assert!(swap(&staged, &install, "app.exe").is_err());
        assert_eq!(
            fs::read_to_string(install.join("app.exe")).unwrap(),
            "old exe"
        );
        assert_eq!(fs::read_to_string(install.join("a.txt")).unwrap(), "old a");
        assert_eq!(fs::read_to_string(install.join("c")).unwrap(), "a file");
        let left: Vec<_> = files_in(&install).unwrap();
        assert!(left
            .iter()
            .all(|p| !p.to_string_lossy().ends_with(OLD_SUFFIX)));
    }

    #[test]
    fn rejects_bad_archives() {
        let tmp = tempfile::tempdir().unwrap();
        let zip = tmp.path().join("evil.zip");
        make_zip(&zip, &[("../evil.exe", "x")]);
        assert!(unpack(&zip, &tmp.path().join("out")).is_err());
        assert!(!tmp.path().join("evil.exe").exists());

        let zip = tmp.path().join("none.zip");
        make_zip(&zip, &[("readme.txt", "x")]);
        let staged = unpack(&zip, &tmp.path().join("out2")).unwrap();
        assert!(find_exe(&staged, "app.exe").is_err());

        let not_zip = tmp.path().join("not.zip");
        fs::write(&not_zip, "hello").unwrap();
        assert!(unpack(&not_zip, &tmp.path().join("out3")).is_err());
    }
}
