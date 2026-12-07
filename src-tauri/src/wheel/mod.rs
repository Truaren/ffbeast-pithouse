//! Wheel service: one thread owns the device, reconnects when it disappears,
//! executes requests and publishes its state.

pub mod protocol;
#[cfg(any(test, debug_assertions))]
pub mod simulator;

use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, TryRecvError};
use std::thread;
use std::time::{Duration, Instant};

use hidapi::HidApi;
use serde::Serialize;

use crate::hid::{read_latest, Transport};
use protocol::*;

const RECONNECT_INTERVAL: Duration = Duration::from_millis(1000);
/// State is sent to the UI at most once per frame; the device reports faster.
const STATE_INTERVAL: Duration = Duration::from_millis(16);
const READ_TIMEOUT_MS: i32 = 8;
const REPLY_TIMEOUT: Duration = Duration::from_secs(5);

/// Everything the UI needs to know about a connected wheel.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Snapshot {
    pub license: License,
    pub settings: DeviceSettings,
}

#[derive(Debug, Clone)]
pub enum WheelEvent {
    Connected(Box<Snapshot>),
    Disconnected,
    State(DeviceState),
}

enum Job {
    Snapshot,
    Settings(Vec<SettingWrite>),
    Command(Command),
    Activate(String),
}

type Reply = Result<Option<Snapshot>, String>;

struct Request {
    job: Job,
    reply: Sender<Reply>,
}

/// Looks for a wheel and opens it. `Ok(None)` means no wheel is plugged in.
pub type Opener = Box<dyn FnMut() -> Result<Option<Box<dyn Transport>>, String> + Send>;

pub struct Wheel {
    tx: Sender<Request>,
}

impl Wheel {
    pub fn spawn(opener: Opener, emit: impl Fn(WheelEvent) + Send + 'static) -> Self {
        let (tx, rx) = mpsc::channel();
        thread::Builder::new()
            .name("wheel".into())
            .spawn(move || service(opener, rx, emit))
            .expect("failed to start the wheel thread");
        Self { tx }
    }

    fn request(&self, job: Job) -> Reply {
        let (reply, rx) = mpsc::channel();
        self.tx
            .send(Request { job, reply })
            .map_err(|_| "Wheel service has stopped".to_string())?;
        rx.recv_timeout(REPLY_TIMEOUT)
            .map_err(|_| "The wheel did not respond".to_string())?
    }

    /// Reads license and settings from the device; `None` if not connected.
    pub fn snapshot(&self) -> Reply {
        self.request(Job::Snapshot)
    }

    pub fn write_settings(&self, writes: Vec<SettingWrite>) -> Result<(), String> {
        self.request(Job::Settings(writes)).map(|_| ())
    }

    pub fn command(&self, cmd: Command) -> Result<(), String> {
        self.request(Job::Command(cmd)).map(|_| ())
    }

    pub fn activate(&self, key: String) -> Result<(), String> {
        self.request(Job::Activate(key)).map(|_| ())
    }
}

/// Opens real hardware through hidapi.
pub fn hid_opener() -> Opener {
    let mut api: Option<HidApi> = None;
    Box::new(move || {
        if api.is_none() {
            api = Some(HidApi::new().map_err(|e| e.to_string())?);
        }
        let Some(api) = api.as_mut() else {
            return Ok(None);
        };
        api.reset_devices().map_err(|e| e.to_string())?;
        api.add_devices(VID, PID).map_err(|e| e.to_string())?;
        // The wheel also exposes a joystick interface, which must stay free
        // for games. Only the vendor interface is ours.
        let path = api
            .device_list()
            .find(|d| d.usage_page() == VENDOR_USAGE_PAGE)
            .or_else(|| api.device_list().find(|d| d.interface_number() == 0))
            .map(|d| d.path().to_owned());
        match path {
            None => Ok(None),
            Some(path) => {
                let dev = api.open_path(&path).map_err(|e| e.to_string())?;
                Ok(Some(Box::new(dev) as Box<dyn Transport>))
            }
        }
    })
}

struct Connection {
    dev: Box<dyn Transport>,
    motion_range: u16,
}

impl Connection {
    fn open(dev: Box<dyn Transport>) -> Result<(Self, Snapshot), String> {
        let mut conn = Self {
            dev,
            motion_range: 0,
        };
        let snapshot = conn.snapshot()?;
        Ok((conn, snapshot))
    }

    fn feature(&mut self, id: u8) -> Result<[u8; PAYLOAD], String> {
        let mut buf = [0u8; REPORT];
        buf[0] = id;
        let n = self.dev.get_feature(&mut buf)?;
        // Some HID stacks trim trailing padding; the longest struct is 47 bytes.
        if n < 48 {
            return Err(format!("Report {id:#04x} is too short: {n} bytes"));
        }
        let mut payload = [0u8; PAYLOAD];
        payload.copy_from_slice(&buf[1..]);
        Ok(payload)
    }

    fn snapshot(&mut self) -> Result<Snapshot, String> {
        let snapshot = Snapshot {
            license: decode_license(&self.feature(REPORT_LICENSE)?),
            settings: DeviceSettings {
                effects: decode_effects(&self.feature(REPORT_EFFECTS)?),
                hardware: decode_hardware(&self.feature(REPORT_HARDWARE)?),
                adc: decode_adc(&self.feature(REPORT_ADC)?),
                gpio: decode_gpio(&self.feature(REPORT_GPIO)?),
            },
        };
        self.motion_range = snapshot.settings.effects.motion_range;
        Ok(snapshot)
    }

    fn run(&mut self, job: Job) -> Reply {
        match job {
            Job::Snapshot => self.snapshot().map(Some),
            Job::Settings(writes) => {
                // Encode everything first: an invalid batch writes nothing.
                let reports = writes
                    .iter()
                    .map(|w| encode_setting(*w))
                    .collect::<Result<Vec<_>, _>>()?;
                for (w, report) in writes.iter().zip(&reports) {
                    self.dev.write(report)?;
                    if w.field == FIELD_MOTION_RANGE {
                        self.motion_range = w.value as u16;
                    }
                }
                Ok(None)
            }
            Job::Command(cmd) => self.dev.write(&encode_command(cmd)).map(|_| None),
            Job::Activate(key) => self.dev.write(&encode_activation(&key)?).map(|_| None),
        }
    }
}

fn service(mut opener: Opener, rx: Receiver<Request>, emit: impl Fn(WheelEvent)) {
    let mut last_error: Option<String> = None;
    loop {
        let opened = match opener() {
            Ok(None) => Ok(None),
            Ok(Some(dev)) => Connection::open(dev).map(Some),
            Err(e) => Err(e),
        };
        match opened {
            Ok(Some((conn, snapshot))) => {
                last_error = None;
                log::info!("wheel connected");
                emit(WheelEvent::Connected(Box::new(snapshot)));
                let keep_running = serve(conn, &rx, &emit);
                log::info!("wheel disconnected");
                emit(WheelEvent::Disconnected);
                if !keep_running {
                    return;
                }
            }
            Ok(None) => last_error = None,
            // Retried every second, so log a problem only when it changes.
            Err(e) => {
                if last_error.as_ref() != Some(&e) {
                    log::warn!("cannot open the wheel: {e}");
                    last_error = Some(e);
                }
            }
        }

        let retry_at = Instant::now() + RECONNECT_INTERVAL;
        loop {
            let wait = retry_at.saturating_duration_since(Instant::now());
            match rx.recv_timeout(wait) {
                Ok(req) => {
                    let _ = req.reply.send(match req.job {
                        Job::Snapshot => Ok(None),
                        _ => Err("The wheel is not connected".into()),
                    });
                }
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
    }
}

/// Serves a connected wheel until it disappears. Returns `false` when the
/// service itself should stop.
fn serve(mut conn: Connection, rx: &Receiver<Request>, emit: &impl Fn(WheelEvent)) -> bool {
    let mut buf = [0u8; REPORT];
    let mut last_sent: Option<(Instant, DeviceState)> = None;
    loop {
        loop {
            match rx.try_recv() {
                Ok(req) => {
                    let _ = req.reply.send(conn.run(req.job));
                }
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return false,
            }
        }
        let n = match read_latest(conn.dev.as_mut(), &mut buf, READ_TIMEOUT_MS) {
            Ok(n) => n,
            Err(e) => {
                log::info!("wheel read failed: {e}");
                return true;
            }
        };
        let Some(state) = decode_state(&buf[..n], conn.motion_range) else {
            continue;
        };
        let due = match &last_sent {
            Some((at, prev)) => at.elapsed() >= STATE_INTERVAL && *prev != state,
            None => true,
        };
        if due {
            emit(WheelEvent::State(state.clone()));
            last_sent = Some((Instant::now(), state));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::simulator::SimulatedWheel;
    use super::*;

    fn start() -> (Wheel, Receiver<WheelEvent>) {
        let (tx, rx) = mpsc::channel();
        let mut first = true;
        let wheel = Wheel::spawn(
            Box::new(move || {
                // Nothing plugged in after the first connection ends.
                Ok(std::mem::take(&mut first)
                    .then(|| Box::new(SimulatedWheel::new()) as Box<dyn Transport>))
            }),
            move |e| {
                let _ = tx.send(e);
            },
        );
        (wheel, rx)
    }

    fn wait_connected(rx: &Receiver<WheelEvent>) -> Snapshot {
        match rx.recv_timeout(Duration::from_secs(2)).unwrap() {
            WheelEvent::Connected(s) => *s,
            other => panic!("expected Connected, got {other:?}"),
        }
    }

    #[test]
    fn connects_and_publishes_state() {
        let (_wheel, rx) = start();
        assert_eq!(wait_connected(&rx).settings.effects.motion_range, 900);
        assert!(matches!(
            rx.recv_timeout(Duration::from_secs(2)).unwrap(),
            WheelEvent::State(_)
        ));
    }

    #[test]
    fn written_settings_read_back() {
        let (wheel, rx) = start();
        let before = wait_connected(&rx).settings;
        wheel
            .write_settings(vec![
                SettingWrite {
                    field: 5,
                    index: 0,
                    value: 540,
                },
                SettingWrite {
                    field: 7,
                    index: 0,
                    value: 20,
                },
                SettingWrite {
                    field: 10,
                    index: 0,
                    value: 33,
                },
                SettingWrite {
                    field: 22,
                    index: 0,
                    value: 1,
                },
                SettingWrite {
                    field: 35,
                    index: 2,
                    value: 30000,
                },
                SettingWrite {
                    field: 28,
                    index: 8,
                    value: 7,
                },
            ])
            .unwrap();
        let after = wheel.snapshot().unwrap().unwrap().settings;
        assert_eq!(after.effects.motion_range, 540);
        assert_eq!(after.effects.soft_stop_range, 20);
        assert_eq!(after.effects.dynamic_dampening_strength, 33);
        assert_eq!(after.hardware.force_direction, 1);
        assert_eq!(after.adc.r_axis_max[2], 30000);
        assert_eq!(after.gpio.pin_mode[8], 7);
        // Fields that the old UI corrupted by writing to the wrong ID.
        assert_eq!(
            after.hardware.position_smoothing,
            before.hardware.position_smoothing
        );
        assert_eq!(
            after.hardware.speed_buffer_size,
            before.hardware.speed_buffer_size
        );
    }

    #[test]
    fn invalid_batch_writes_nothing() {
        let (wheel, rx) = start();
        let before = wait_connected(&rx).settings;
        let result = wheel.write_settings(vec![
            SettingWrite {
                field: 5,
                index: 0,
                value: 540,
            },
            SettingWrite {
                field: 19,
                index: 0,
                value: 900,
            },
        ]);
        assert!(result.is_err());
        assert_eq!(wheel.snapshot().unwrap().unwrap().settings, before);
    }

    #[test]
    fn reboot_disconnects_and_requests_fail_cleanly() {
        let (wheel, rx) = start();
        wait_connected(&rx);
        wheel.command(Command::Reboot).unwrap();
        loop {
            if let WheelEvent::Disconnected = rx.recv_timeout(Duration::from_secs(2)).unwrap() {
                break;
            }
        }
        assert_eq!(wheel.snapshot().unwrap(), None);
        assert!(wheel.command(Command::ResetCenter).is_err());
    }
}
