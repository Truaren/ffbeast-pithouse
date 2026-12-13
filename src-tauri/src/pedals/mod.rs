//! Pedal service: one thread owns the pedals, reconnects, publishes live
//! values and executes requests.

mod descriptor;
pub mod plugin;
pub mod scan;
#[cfg(any(test, debug_assertions))]
pub mod simulator;
pub mod usb;

use std::collections::{BTreeMap, HashMap, HashSet};
use std::panic::{self, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::hid::{read_latest, Transport};
use crate::storage;
use plugin::{Found, PedalConfig, Plugin, RawAxes, Telemetry};
use scan::{Candidate, Choices, Scan, ScanDevice};

/// Folder name of the definition used until the user picks another one.
pub const DEFAULT_PLUGIN: &str = "FEEL-VR Pedals Lite";

const RECONNECT_INTERVAL: Duration = Duration::from_millis(1500);
const LIVE_INTERVAL: Duration = Duration::from_millis(16);
const READ_TIMEOUT_MS: i32 = 8;
/// Pause between rounds while the setup listens and no pedals are connected.
const SCAN_INTERVAL: Duration = Duration::from_millis(4);
const REPLY_TIMEOUT: Duration = Duration::from_secs(5);
/// About ten minutes of samples.
const MAX_SAMPLES: usize = 40_000;

#[derive(Debug, Clone, Serialize)]
pub struct LiveData {
    pub raw: RawAxes,
    pub telemetry: Telemetry,
}

#[derive(Debug, Clone)]
pub enum PedalEvent {
    Connected,
    Disconnected,
    Live(LiveData),
    /// All controllers, while the setup is open.
    Scan(Vec<ScanDevice>),
}

#[derive(Debug, Clone, Serialize)]
pub struct PluginInfo {
    pub id: String,
    pub name: String,
    /// Which pedals report a falling value when pressed.
    pub inverted: BTreeMap<&'static str, bool>,
    /// Pedals it does not have.
    pub missing: Vec<&'static str>,
    /// Pedals on the same axis as another one.
    pub shared: Vec<&'static str>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Status {
    pub connected: bool,
    pub active: String,
    pub plugins: Vec<PluginInfo>,
    /// Current calibration, `None` if it cannot be read.
    pub config: Option<PedalConfig>,
    pub defaults: Option<PedalConfig>,
}

/// Persisted in `pedals.json`.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    active: Option<String>,
    /// Calibration of pedals that cannot store it themselves.
    calibration: HashMap<String, PedalConfig>,
    /// Pedals that were set up without a definition.
    found: BTreeMap<String, Found>,
}

enum Job {
    Status,
    SetConfig(PedalConfig),
    SaveConfig,
    Select(String),
    Scan(bool, Option<String>),
    UseFound(String, Choices),
    StartRecording,
    StopRecording,
}

enum Answer {
    Done,
    Status(Box<Status>),
    Recording(String),
}

struct Request {
    job: Job,
    reply: Sender<Result<Answer, String>>,
}

pub struct Link {
    pub input: Box<dyn Transport>,
    pub config: Option<Box<dyn Transport>>,
}

/// The USB side, real or simulated.
pub trait Ports: Send {
    fn open(&mut self, plugin: &Plugin) -> Result<Option<Link>, String>;
    /// Opens game controllers whose path is not in `known`.
    fn controllers(&mut self, known: &HashSet<String>) -> Result<Vec<Candidate>, String>;
}

pub type Opener = Box<dyn Ports>;

pub struct Pedals {
    tx: Sender<Request>,
}

impl Pedals {
    pub fn spawn(
        plugins: BTreeMap<String, Plugin>,
        saved_path: PathBuf,
        opener: Opener,
        emit: impl Fn(PedalEvent) + Send + 'static,
    ) -> Self {
        let (tx, rx) = mpsc::channel();
        thread::Builder::new()
            .name("pedals".into())
            .spawn(move || Service::new(plugins, saved_path, opener).run(rx, emit))
            .expect("failed to start the pedal thread");
        Self { tx }
    }

    fn request(&self, job: Job) -> Result<Answer, String> {
        let (reply, rx) = mpsc::channel();
        self.tx
            .send(Request { job, reply })
            .map_err(|_| "Pedal service has stopped".to_string())?;
        rx.recv_timeout(REPLY_TIMEOUT)
            .map_err(|_| "The pedals did not respond".to_string())?
    }

    pub fn status(&self) -> Result<Status, String> {
        match self.request(Job::Status)? {
            Answer::Status(s) => Ok(*s),
            _ => Err("Unexpected reply".into()),
        }
    }

    pub fn set_config(&self, c: PedalConfig) -> Result<(), String> {
        self.request(Job::SetConfig(c)).map(|_| ())
    }

    pub fn save_config(&self) -> Result<(), String> {
        self.request(Job::SaveConfig).map(|_| ())
    }

    pub fn select(&self, id: String) -> Result<(), String> {
        self.request(Job::Select(id)).map(|_| ())
    }

    /// Listens to all controllers, or stops it. With `definition`, its device
    /// has the axes of that definition instead of those it describes itself.
    pub fn scan(&self, on: bool, definition: Option<String>) -> Result<(), String> {
        self.request(Job::Scan(on, definition)).map(|_| ())
    }

    /// Uses a controller from the scan as pedals from now on.
    pub fn use_found(&self, device: String, choices: Choices) -> Result<(), String> {
        self.request(Job::UseFound(device, choices)).map(|_| ())
    }

    pub fn start_recording(&self) -> Result<(), String> {
        self.request(Job::StartRecording).map(|_| ())
    }

    pub fn stop_recording(&self) -> Result<String, String> {
        match self.request(Job::StopRecording)? {
            Answer::Recording(text) => Ok(text),
            _ => Err("Unexpected reply".into()),
        }
    }
}

/// What the service loop keeps between rounds.
struct Loop {
    buf: [u8; 1025],
    last_error: Option<String>,
    retry_at: Instant,
    live_at: Instant,
    scan_at: Instant,
}

struct Service {
    plugins: BTreeMap<String, Plugin>,
    saved: Saved,
    saved_path: PathBuf,
    active: String,
    opener: Opener,
    link: Option<Link>,
    /// Calibration in use by pedals that cannot store it themselves.
    software: Option<PedalConfig>,
    recording: Option<(Instant, Vec<(u128, LiveData)>)>,
    /// Last known values; a report may contain only some of them.
    raw: RawAxes,
    scan: Option<Scan>,
}

impl Service {
    fn new(mut plugins: BTreeMap<String, Plugin>, saved_path: PathBuf, opener: Opener) -> Self {
        let saved: Saved = storage::read(&saved_path).unwrap_or_default();
        plugins.extend(saved.found.iter().map(|(id, f)| (id.clone(), f.plugin())));
        let active = saved
            .active
            .clone()
            .filter(|id| plugins.contains_key(id))
            .unwrap_or_else(|| DEFAULT_PLUGIN.to_string());
        let software = saved.calibration.get(&active).copied();
        Self {
            plugins,
            saved,
            saved_path,
            active,
            opener,
            link: None,
            software,
            recording: None,
            raw: RawAxes::default(),
            scan: None,
        }
    }

    fn run(mut self, rx: Receiver<Request>, emit: impl Fn(PedalEvent)) {
        let mut loop_state = Loop {
            buf: [0u8; 1025],
            last_error: None,
            retry_at: Instant::now(),
            live_at: Instant::now(),
            scan_at: Instant::now(),
        };
        loop {
            // A bug must not stop the pedals for the rest of the session: the
            // panic is logged by the hook, and the pedals connect again.
            let step =
                panic::catch_unwind(AssertUnwindSafe(|| self.step(&rx, &emit, &mut loop_state)));
            match step {
                Ok(true) => {}
                Ok(false) => return,
                Err(_) => {
                    log::error!("the pedal service failed and starts over");
                    let was_connected = self.link.is_some();
                    self.disconnect();
                    self.scan = None;
                    if was_connected {
                        emit(PedalEvent::Disconnected);
                    }
                    loop_state.retry_at = Instant::now() + RECONNECT_INTERVAL;
                }
            }
        }
    }

    /// One round of the service. Returns `false` when it should stop.
    fn step(&mut self, rx: &Receiver<Request>, emit: &impl Fn(PedalEvent), l: &mut Loop) -> bool {
        if self.link.is_none() && Instant::now() >= l.retry_at {
            match self.connect() {
                Ok(true) => {
                    l.last_error = None;
                    if let Ok(p) = self.plugin() {
                        let calibration = self.link.as_ref().is_some_and(|k| k.config.is_some());
                        log::info!(
                            "pedals connected: {} ({:04X}:{:04X}), calibration {}",
                            p.name,
                            p.vendor_id,
                            p.product_id,
                            match (&p.device_config, calibration) {
                                (None, _) => "kept by the app",
                                (Some(_), true) => "in the pedals",
                                (Some(_), false) => "in the pedals, but not reachable",
                            }
                        );
                    }
                    emit(PedalEvent::Connected);
                }
                Ok(false) => l.last_error = None,
                // Retried all the time, so log a problem only when it changes.
                Err(e) => {
                    if l.last_error.as_ref() != Some(&e) {
                        log::warn!("cannot open the pedals: {e}");
                        l.last_error = Some(e);
                    }
                }
            }
            l.retry_at = Instant::now() + RECONNECT_INTERVAL;
        }

        if let Some(link) = self.link.as_mut() {
            match read_latest(link.input.as_mut(), &mut l.buf, READ_TIMEOUT_MS) {
                Ok(0) => {}
                Ok(n) => {
                    if l.live_at.elapsed() >= LIVE_INTERVAL {
                        l.live_at = Instant::now();
                        let report = l.buf[..n].to_vec();
                        if let Some(live) = self.live(&report) {
                            emit(PedalEvent::Live(live));
                        }
                    }
                }
                Err(e) => {
                    log::info!("pedals disconnected: {e}");
                    self.disconnect();
                    emit(PedalEvent::Disconnected);
                    l.retry_at = Instant::now() + RECONNECT_INTERVAL;
                }
            }
        }

        if let Some(scan) = self.scan.as_mut() {
            scan.poll(self.opener.as_mut(), &self.plugins);
            if l.scan_at.elapsed() >= LIVE_INTERVAL {
                l.scan_at = Instant::now();
                emit(PedalEvent::Scan(scan.snapshot(&self.plugins)));
            }
        }

        let mut wait = if self.link.is_some() {
            Duration::ZERO
        } else if self.scan.is_some() {
            SCAN_INTERVAL
        } else {
            l.retry_at.saturating_duration_since(Instant::now())
        };
        loop {
            match rx.recv_timeout(wait) {
                Ok(req) => {
                    let was_connected = self.link.is_some();
                    let reselects = matches!(req.job, Job::Select(_) | Job::UseFound(..));
                    let _ = req.reply.send(self.handle(req.job));
                    if was_connected && self.link.is_none() {
                        emit(PedalEvent::Disconnected);
                    }
                    if reselects && self.link.is_none() {
                        l.retry_at = Instant::now();
                    }
                    // Answer what else is waiting, then go on.
                    wait = Duration::ZERO;
                }
                Err(RecvTimeoutError::Timeout) => return true,
                Err(RecvTimeoutError::Disconnected) => return false,
            }
        }
    }

    fn disconnect(&mut self) {
        self.link = None;
        self.recording = None;
        self.raw = RawAxes::default();
    }

    fn connect(&mut self) -> Result<bool, String> {
        let Some(plugin) = self.plugins.get(&self.active) else {
            return Ok(false);
        };
        self.link = self.opener.open(plugin)?;
        Ok(self.link.is_some())
    }

    fn plugin(&self) -> Result<&Plugin, String> {
        self.plugins
            .get(&self.active)
            .ok_or_else(|| "No pedals are selected".to_string())
    }

    fn live(&mut self, report: &[u8]) -> Option<LiveData> {
        let plugin = self.plugins.get(&self.active)?;
        plugin.update(&mut self.raw, report);
        let raw = self.raw;
        let config = self.software.unwrap_or_else(|| plugin.defaults());
        let live = LiveData {
            raw,
            telemetry: plugin.telemetry(&raw, &config),
        };
        if let Some((start, samples)) = self.recording.as_mut() {
            if samples.len() < MAX_SAMPLES {
                samples.push((start.elapsed().as_millis(), live.clone()));
            }
        }
        Some(live)
    }

    fn config_device(&mut self) -> Result<&mut Box<dyn Transport>, String> {
        self.link
            .as_mut()
            .and_then(|l| l.config.as_mut())
            .ok_or_else(|| "The pedal calibration is not accessible".to_string())
    }

    fn read_config(&mut self) -> Result<PedalConfig, String> {
        let plugin = self.plugin()?;
        let Some(dc) = plugin.device_config.clone() else {
            return Ok(self.software.unwrap_or_else(|| plugin.defaults()));
        };
        let mut buf = vec![0u8; dc.size];
        buf[0] = dc.report_id;
        let n = self.config_device()?.get_feature(&mut buf)?;
        dc.decode(&buf[..n.min(dc.size)])
    }

    fn set_config(&mut self, c: PedalConfig) -> Result<(), String> {
        let Some(dc) = &self.plugin()?.device_config else {
            self.software = Some(c);
            return Ok(());
        };
        let report = dc.encode(&c)?;
        self.config_device()?.send_feature(&report)
    }

    fn save_config(&mut self) -> Result<(), String> {
        match self.software {
            Some(c) => log::info!(
                "pedal calibration of {} saved by the app: {c:?}",
                self.active
            ),
            None => log::info!("pedal calibration of {} saved in the pedals", self.active),
        }
        if let Some(dc) = &self.plugin()?.device_config {
            let report = dc.save.clone();
            return self.config_device()?.send_feature(&report);
        }
        if let Some(c) = self.software {
            self.saved.calibration.insert(self.active.clone(), c);
        }
        storage::write(&self.saved_path, &self.saved)
    }

    fn select(&mut self, id: String) -> Result<(), String> {
        if !self.plugins.contains_key(&id) {
            return Err(format!("There is no pedal definition \"{id}\""));
        }
        log::info!("pedals selected: {id}");
        self.disconnect();
        self.software = self.saved.calibration.get(&id).copied();
        self.active.clone_from(&id);
        self.saved.active = Some(id);
        storage::write(&self.saved_path, &self.saved)
    }

    fn use_found(&mut self, device: &str, choices: &Choices) -> Result<(), String> {
        let scan = self.scan.as_ref().ok_or("The setup is not running")?;
        let (id, found, config) = scan.choose(device, choices)?;
        log::info!(
            "pedals set up: {} ({:04X}:{:04X}), throttle {}, brake {}, clutch {}, {config:?}",
            found.name,
            found.vendor_id,
            found.product_id,
            found.throttle.is_some(),
            found.brake.is_some(),
            found.clutch.is_some()
        );
        self.plugins.insert(id.clone(), found.plugin());
        self.saved.found.insert(id.clone(), found);
        self.saved.calibration.insert(id.clone(), config);
        self.select(id)
    }

    fn status(&mut self) -> Status {
        let config = if self.link.is_some() {
            self.read_config()
                .map_err(|e| log::warn!("pedal calibration: {e}"))
                .ok()
        } else {
            None
        };
        let inverted = |a: &Option<plugin::Axis>| a.as_ref().is_some_and(|a| a.inverted);
        Status {
            connected: self.link.is_some(),
            active: self.active.clone(),
            config,
            defaults: self.plugin().ok().map(Plugin::defaults),
            plugins: self
                .plugins
                .iter()
                .map(|(id, p)| PluginInfo {
                    missing: scan::pedals(p)
                        .iter()
                        .filter(|(_, a)| a.is_none())
                        .map(|(pedal, _)| *pedal)
                        .collect(),
                    shared: shared(p),
                    id: id.clone(),
                    name: p.name.clone(),
                    inverted: BTreeMap::from([
                        ("throttle", inverted(&p.throttle)),
                        ("brake", inverted(&p.brake)),
                        ("clutch", inverted(&p.clutch)),
                    ]),
                })
                .collect(),
        }
    }

    fn handle(&mut self, job: Job) -> Result<Answer, String> {
        match job {
            Job::Status => Ok(Answer::Status(Box::new(self.status()))),
            Job::SetConfig(c) => self.set_config(c).map(|_| Answer::Done),
            Job::SaveConfig => self.save_config().map(|_| Answer::Done),
            Job::Select(id) => self.select(id).map(|_| Answer::Done),
            Job::Scan(on, definition) => {
                log::info!("pedal setup {}", if on { "started" } else { "closed" });
                self.scan = on.then(|| Scan::new(definition));
                Ok(Answer::Done)
            }
            Job::UseFound(device, choices) => {
                self.use_found(&device, &choices).map(|_| Answer::Done)
            }
            Job::StartRecording => {
                if self.link.is_none() {
                    return Err("The pedals are not connected".into());
                }
                self.recording = Some((Instant::now(), Vec::new()));
                Ok(Answer::Done)
            }
            Job::StopRecording => {
                let (_, samples) = self.recording.take().ok_or("Nothing is being recorded")?;
                if samples.is_empty() {
                    return Err("No data was recorded".into());
                }
                Ok(Answer::Recording(recording_to_text(&samples)))
            }
        }
    }
}

fn shared(p: &Plugin) -> Vec<&'static str> {
    let all = scan::pedals(p);
    let same = |a: &Option<plugin::Axis>, b: &Option<plugin::Axis>| match (a, b) {
        (Some(a), Some(b)) => a.field.is_some() && a.field == b.field,
        _ => false,
    };
    all.iter()
        .filter(|(pedal, a)| all.iter().any(|(other, b)| other != pedal && same(a, b)))
        .map(|(pedal, _)| *pedal)
        .collect()
}

fn recording_to_text(samples: &[(u128, LiveData)]) -> String {
    let mut out = String::from(
        "TimeMs\tThrottleRaw\tBrakeRaw\tClutchRaw\tThrottleRatio\tBrakeRatio\tClutchRatio\n",
    );
    for (t, d) in samples {
        out.push_str(&format!(
            "{t}\t{}\t{}\t{}\t{:.4}\t{:.4}\t{:.4}\n",
            d.raw.throttle,
            d.raw.brake,
            d.raw.clutch,
            d.telemetry.throttle,
            d.telemetry.brake,
            d.telemetry.clutch
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn start(saved: &Path) -> (Pedals, Receiver<PedalEvent>) {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../pedals");
        let (tx, rx) = mpsc::channel();
        let pedals = Pedals::spawn(
            plugin::load_all(&[&dir]),
            saved.to_path_buf(),
            simulator::opener(),
            move |e| {
                let _ = tx.send(e);
            },
        );
        (pedals, rx)
    }

    #[test]
    fn default_pedals_connect_and_calibrate() {
        let tmp = tempfile::tempdir().unwrap();
        let (pedals, rx) = start(&tmp.path().join("pedals.json"));
        let first = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(matches!(first, PedalEvent::Connected));
        let live = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(matches!(live, PedalEvent::Live(_)));

        let status = pedals.status().unwrap();
        assert!(status.connected);
        assert_eq!(status.active, DEFAULT_PLUGIN);
        let mut config = status.config.unwrap();
        assert_eq!(config, status.defaults.unwrap());

        config.throtl_max = 15000;
        pedals.set_config(config).unwrap();
        pedals.save_config().unwrap();
        assert_eq!(pedals.status().unwrap().config, Some(config));
    }

    #[test]
    fn selection_and_software_calibration_survive_restart() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("pedals.json");
        let (pedals, rx) = start(&file);
        rx.recv_timeout(Duration::from_secs(2)).unwrap();
        pedals.select("Moza Pedals".into()).unwrap();
        let status = pedals.status().unwrap();
        assert!(!status.connected, "only FEEL-VR pedals are simulated");
        let mut config = status.defaults.unwrap();
        config.brake_max = 50_000;
        pedals.set_config(config).unwrap();
        pedals.save_config().unwrap();
        drop(pedals);

        let (pedals, _rx) = start(&file);
        assert_eq!(pedals.status().unwrap().active, "Moza Pedals");
        let saved: Saved = storage::read(&file).unwrap();
        assert_eq!(saved.calibration["Moza Pedals"], config);
        assert!(pedals.select("nope".into()).is_err());
    }

    type Feet = std::sync::Arc<std::sync::Mutex<[f64; 3]>>;

    fn start_with_feet(saved: &Path) -> (Pedals, Receiver<PedalEvent>, Feet) {
        let feet = Feet::default();
        let (tx, rx) = mpsc::channel();
        let pedals = Pedals::spawn(
            plugin::load_all(&[&Path::new(env!("CARGO_MANIFEST_DIR")).join("../pedals")]),
            saved.to_path_buf(),
            simulator::with_feet(simulator::Feet::Set(feet.clone())),
            move |e| {
                let _ = tx.send(e);
            },
        );
        (pedals, rx, feet)
    }

    /// Waits until the pedals have moved and returns the newest event of a kind.
    fn latest<T>(rx: &Receiver<PedalEvent>, pick: impl Fn(PedalEvent) -> Option<T>) -> T {
        thread::sleep(Duration::from_millis(120));
        let newest = rx.try_iter().filter_map(&pick).last();
        newest.unwrap_or_else(|| loop {
            let event = rx.recv_timeout(Duration::from_secs(3)).unwrap();
            if let Some(value) = pick(event) {
                return value;
            }
        })
    }

    fn scanned(rx: &Receiver<PedalEvent>, name: &str) -> ScanDevice {
        latest(rx, |e| match e {
            PedalEvent::Scan(all) => all.into_iter().find(|d| d.name == name),
            _ => None,
        })
    }

    fn telemetry(rx: &Receiver<PedalEvent>) -> Telemetry {
        latest(rx, |e| match e {
            PedalEvent::Live(live) => Some(live.telemetry),
            _ => None,
        })
    }

    fn choice(axis: usize, inverted: bool, min: i32, max: i32) -> Option<scan::Choice> {
        Some(scan::Choice {
            axis,
            inverted,
            min,
            max,
        })
    }

    #[test]
    fn throttle_and_brake_on_one_axis_work_after_a_restart() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("pedals.json");
        let (pedals, rx, feet) = start_with_feet(&file);
        let choices = Choices {
            throttle: choice(0, false, 32768, 62768),
            brake: choice(0, true, 4768, 32768),
            clutch: None,
        };
        assert!(
            pedals
                .use_found("One-axis Pedals".into(), choices.clone())
                .is_err(),
            "the setup is not open"
        );
        pedals.scan(true, None).unwrap();
        let device = scanned(&rx, "One-axis Pedals");
        assert!(device.assigned.is_empty() && device.plugin.is_none());
        assert_eq!(device.axes[0].value, Some(32768));
        *feet.lock().unwrap() = [0.0, 1.0, 0.0];
        assert_eq!(
            scanned(&rx, "One-axis Pedals").axes[0].value,
            Some(4768),
            "the brake pulls the same axis down"
        );

        pedals.use_found(device.id.clone(), choices).unwrap();
        let t = telemetry(&rx);
        assert_eq!((t.throttle, t.brake, t.clutch), (0.0, 1.0, 0.0));
        let device = scanned(&rx, "One-axis Pedals");
        assert_eq!(device.assigned.get("brake"), Some(&0));
        assert_eq!(device.found, Some(pedals.status().unwrap().active));
        let status = pedals.status().unwrap();
        let info = status.plugins.iter().find(|p| p.id == status.active);
        let info = info.unwrap();
        assert_eq!(info.missing, ["clutch"]);
        assert_eq!(info.shared, ["throttle", "brake"]);
        assert!(status
            .plugins
            .iter()
            .filter(|p| p.id != info.id)
            .all(|p| p.shared.is_empty()));
        drop(pedals);

        let (pedals, rx, feet) = start_with_feet(&file);
        *feet.lock().unwrap() = [0.5, 0.0, 0.0];
        let t = telemetry(&rx);
        assert_eq!((t.throttle, t.brake), (0.5, 0.0));
        let status = pedals.status().unwrap();
        assert!(status.connected && status.active.starts_with("found:1111:0001"));
    }

    #[test]
    fn packed_inverted_axes_and_bad_choices() {
        let tmp = tempfile::tempdir().unwrap();
        let (pedals, rx, feet) = start_with_feet(&tmp.path().join("pedals.json"));
        pedals.scan(true, None).unwrap();
        let device = scanned(&rx, "Inverted Pedals");
        let values: Vec<_> = device.axes.iter().map(|a| a.value.unwrap()).collect();
        assert_eq!(values, [3900, 3700, 4000]);

        let before = pedals.status().unwrap().active;
        for bad in [
            Choices::default(),
            Choices {
                brake: choice(9, false, 0, 5),
                ..Choices::default()
            },
            Choices {
                brake: choice(1, false, 5, 5),
                ..Choices::default()
            },
        ] {
            assert!(pedals.use_found(device.id.clone(), bad).is_err());
        }
        assert_eq!(pedals.status().unwrap().active, before);

        *feet.lock().unwrap() = [1.0, 0.0, 0.5];
        pedals
            .use_found(
                device.id,
                Choices {
                    throttle: choice(0, true, 200, 3900),
                    brake: choice(1, true, 1200, 3700),
                    clutch: choice(2, true, 400, 4000),
                },
            )
            .unwrap();
        let t = telemetry(&rx);
        assert_eq!((t.throttle, t.brake, t.clutch), (1.0, 0.0, 0.5));
    }

    #[test]
    fn pedals_that_keep_their_calibration_have_fixed_axes() {
        let tmp = tempfile::tempdir().unwrap();
        let (pedals, rx, _feet) = start_with_feet(&tmp.path().join("pedals.json"));
        pedals.scan(true, None).unwrap();
        let device = scanned(&rx, "FEEL-VR Pedals Lite");
        assert_eq!(device.plugin.as_deref(), Some(DEFAULT_PLUGIN));
        assert_eq!(device.assigned.len(), 3);
        let choices = Choices {
            throttle: choice(0, true, 0, 5),
            ..Choices::default()
        };
        assert!(pedals.use_found(device.id, choices).is_err());

        pedals.scan(false, None).unwrap();
        thread::sleep(Duration::from_millis(50));
        rx.try_iter().for_each(drop);
        thread::sleep(Duration::from_millis(80));
        assert!(!rx.try_iter().any(|e| matches!(e, PedalEvent::Scan(_))));
    }

    #[test]
    fn recording_produces_a_table() {
        let tmp = tempfile::tempdir().unwrap();
        let (pedals, rx) = start(&tmp.path().join("pedals.json"));
        rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(pedals.stop_recording().is_err());
        pedals.start_recording().unwrap();
        thread::sleep(Duration::from_millis(100));
        let text = pedals.stop_recording().unwrap();
        assert!(text.starts_with("TimeMs\t"));
        assert!(text.lines().count() > 2);
        assert!(text.lines().all(|l| l.split('\t').count() == 7));
    }
}
