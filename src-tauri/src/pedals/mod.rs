//! Pedal service: one thread owns the pedals, reconnects, publishes live
//! values and executes requests.

pub mod plugin;
#[cfg(any(test, debug_assertions))]
pub mod simulator;

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, TryRecvError};
use std::thread;
use std::time::{Duration, Instant};

use hidapi::HidApi;
use serde::{Deserialize, Serialize};

use crate::hid::{read_latest, Transport};
use crate::storage;
use plugin::{PedalConfig, Plugin, RawAxes, Telemetry};

/// Folder name of the definition used until the user picks another one.
pub const DEFAULT_PLUGIN: &str = "FEEL-VR Pedals Lite";

const RECONNECT_INTERVAL: Duration = Duration::from_millis(1500);
const LIVE_INTERVAL: Duration = Duration::from_millis(16);
const READ_TIMEOUT_MS: i32 = 8;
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
}

#[derive(Debug, Clone, Serialize)]
pub struct PluginInfo {
    pub id: String,
    pub name: String,
    /// Which pedals report a falling value when pressed.
    pub inverted: BTreeMap<&'static str, bool>,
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
}

enum Job {
    Status,
    SetConfig(PedalConfig),
    SaveConfig,
    Select(String),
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

pub type Opener = Box<dyn FnMut(&Plugin) -> Result<Option<Link>, String> + Send>;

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

/// Opens real hardware through hidapi.
pub fn hid_opener() -> Opener {
    let mut api: Option<HidApi> = None;
    Box::new(move |plugin| {
        if api.is_none() {
            api = Some(HidApi::new().map_err(|e| e.to_string())?);
        }
        let Some(api) = api.as_mut() else {
            return Ok(None);
        };
        api.reset_devices().map_err(|e| e.to_string())?;
        api.add_devices(plugin.vendor_id, plugin.product_id)
            .map_err(|e| e.to_string())?;
        let found: Vec<_> = api.device_list().collect();
        let Some(input) = found
            .iter()
            .find(|d| d.usage_page() == 0x01)
            .or(found.first())
        else {
            return Ok(None);
        };
        let config = plugin.device_config.as_ref().and_then(|_| {
            found
                .iter()
                .find(|d| d.usage_page() == 0xFF00)
                .or_else(|| found.iter().find(|d| d.path() != input.path()))
        });
        let open = |path| -> Result<Box<dyn Transport>, String> {
            let dev = api.open_path(path).map_err(|e| e.to_string())?;
            Ok(Box::new(dev))
        };
        Ok(Some(Link {
            input: open(input.path())?,
            config: config.and_then(|d| {
                open(d.path())
                    .map_err(|e| log::warn!("pedal calibration is not accessible: {e}"))
                    .ok()
            }),
        }))
    })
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
}

impl Service {
    fn new(plugins: BTreeMap<String, Plugin>, saved_path: PathBuf, opener: Opener) -> Self {
        let saved: Saved = storage::read(&saved_path).unwrap_or_default();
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
        }
    }

    fn run(mut self, rx: Receiver<Request>, emit: impl Fn(PedalEvent)) {
        let mut last_error: Option<String> = None;
        loop {
            match self.connect() {
                Ok(true) => {
                    last_error = None;
                    emit(PedalEvent::Connected);
                    let keep_running = self.serve(&rx, &emit);
                    self.link = None;
                    self.recording = None;
                    emit(PedalEvent::Disconnected);
                    if !keep_running {
                        return;
                    }
                }
                Ok(false) => last_error = None,
                // Retried all the time, so log a problem only when it changes.
                Err(e) => {
                    if last_error.as_ref() != Some(&e) {
                        log::warn!("cannot open the pedals: {e}");
                        last_error = Some(e);
                    }
                }
            }

            let retry_at = Instant::now() + RECONNECT_INTERVAL;
            loop {
                let wait = retry_at.saturating_duration_since(Instant::now());
                match rx.recv_timeout(wait) {
                    Ok(req) => {
                        let reselected = matches!(req.job, Job::Select(_));
                        let _ = req.reply.send(self.handle(req.job));
                        if reselected {
                            break;
                        }
                    }
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
        }
    }

    /// Serves connected pedals until they disappear or others are selected.
    /// Returns `false` when the service itself should stop.
    fn serve(&mut self, rx: &Receiver<Request>, emit: &impl Fn(PedalEvent)) -> bool {
        let mut buf = [0u8; 1025];
        let mut last_sent = Instant::now();
        while let Some(link) = self.link.as_mut() {
            match read_latest(link.input.as_mut(), &mut buf, READ_TIMEOUT_MS) {
                Ok(0) => {}
                Ok(n) => {
                    if last_sent.elapsed() >= LIVE_INTERVAL {
                        last_sent = Instant::now();
                        if let Some(live) = self.live(&buf[..n]) {
                            emit(PedalEvent::Live(live));
                        }
                    }
                }
                Err(e) => {
                    log::info!("pedal read failed: {e}");
                    return true;
                }
            }
            loop {
                match rx.try_recv() {
                    Ok(req) => {
                        let _ = req.reply.send(self.handle(req.job));
                    }
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) => return false,
                }
            }
        }
        true
    }

    fn connect(&mut self) -> Result<bool, String> {
        let Some(plugin) = self.plugins.get(&self.active) else {
            return Ok(false);
        };
        self.link = (self.opener)(plugin)?;
        Ok(self.link.is_some())
    }

    fn plugin(&self) -> Result<&Plugin, String> {
        self.plugins
            .get(&self.active)
            .ok_or_else(|| "No pedals are selected".to_string())
    }

    fn live(&mut self, report: &[u8]) -> Option<LiveData> {
        let plugin = self.plugins.get(&self.active)?;
        let raw = plugin.raw(report);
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
        self.link = None;
        self.recording = None;
        self.software = self.saved.calibration.get(&id).copied();
        self.active.clone_from(&id);
        self.saved.active = Some(id);
        storage::write(&self.saved_path, &self.saved)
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
