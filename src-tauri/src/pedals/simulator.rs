//! Simulated pedals, for tests and for `PITHOUSE_SIMULATE`: FEEL-VR pedals that
//! keep their calibration, and two controllers without a definition.
//!
//! They move on their own, or follow the file in `PITHOUSE_PEDALS` with the
//! travel of throttle, brake and clutch, for example `0.5 0 1`.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use super::descriptor;
use super::plugin::{Place, Plugin};
use super::scan::Candidate;
use super::{Link, Opener, Ports};
use crate::hid::Transport;

const DEFAULT_CONFIG: [u8; 17] = [3, 0, 0, 0, 0x40, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0x40];

/// Report 1: X and Y from 0 to 65535. Throttle and brake share X.
#[rustfmt::skip]
const SHARED: &[u8] = &[
    0x05, 0x01, 0x09, 0x04, 0xA1, 0x01, 0x85, 0x01, 0x09, 0x30, 0x09, 0x31,
    0x15, 0x00, 0x26, 0xFF, 0xFF, 0x75, 0x10, 0x95, 0x02, 0x81, 0x02, 0xC0,
];
/// Three axes of 12 bits and 4 bits of padding. All fall when pressed.
#[rustfmt::skip]
const INVERTED: &[u8] = &[
    0x05, 0x01, 0x09, 0x04, 0xA1, 0x01, 0x09, 0x32, 0x09, 0x33, 0x09, 0x34,
    0x15, 0x00, 0x26, 0xFF, 0x0F, 0x75, 0x0C, 0x95, 0x03, 0x81, 0x02,
    0x75, 0x04, 0x95, 0x01, 0x81, 0x03, 0xC0,
];

#[derive(Clone, Copy)]
enum Model {
    FeelVr,
    Shared,
    Inverted,
}

const DEVICES: [(Model, &str, u16, u16, &[u8]); 3] = [
    (Model::FeelVr, "FEEL VR", 0x0483, 0xA2EA, &[]),
    (Model::Shared, "One-axis Pedals", 0x1111, 1, SHARED),
    (Model::Inverted, "Inverted Pedals", 0x2222, 1, INVERTED),
];

fn unsupported<T>() -> Result<T, String> {
    Err("not supported".into())
}

#[derive(Clone)]
pub enum Feet {
    Wave(Instant),
    File(PathBuf, [f64; 3]),
    #[cfg(test)]
    Set(Arc<Mutex<[f64; 3]>>),
}

impl Feet {
    /// Throttle, brake and clutch, 0 to 1.
    fn travel(&mut self) -> [f64; 3] {
        match self {
            Feet::Wave(start) => {
                let t = start.elapsed().as_secs_f64();
                [0.0, 2.0, 4.0].map(|phase| ((t + phase).sin() + 1.0) / 2.0)
            }
            Feet::File(path, last) => {
                let text = std::fs::read_to_string(path).unwrap_or_default();
                let values: Vec<f64> = text
                    .split_whitespace()
                    .filter_map(|v| v.parse().ok())
                    .collect();
                if let [t, b, c] = values[..] {
                    *last = [t, b, c];
                }
                *last
            }
            #[cfg(test)]
            Feet::Set(values) => *values.lock().unwrap(),
        }
    }
}

struct Input {
    model: Model,
    feet: Feet,
    next: Instant,
}

impl Input {
    fn new(model: Model, feet: Feet) -> Box<Self> {
        Box::new(Self {
            model,
            feet,
            next: Instant::now(),
        })
    }
}

impl Transport for Input {
    fn read(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String> {
        let wait = self.next.saturating_duration_since(Instant::now());
        if !wait.is_zero() {
            if timeout_ms == 0 {
                return Ok(0);
            }
            thread::sleep(wait);
        }
        self.next = Instant::now() + Duration::from_millis(4);
        let [throttle, brake, clutch] = self.feet.travel();
        match self.model {
            Model::FeelVr => {
                buf[0] = 1;
                buf[1..3].copy_from_slice(&(((1.0 - throttle) * 16384.0) as u16).to_le_bytes());
                buf[3..6].copy_from_slice(&((brake * 16_777_215.0) as u32).to_le_bytes()[..3]);
                buf[6] = 0;
                buf[7..9].copy_from_slice(&((clutch * 16384.0) as u16).to_le_bytes());
                Ok(9)
            }
            Model::Shared => {
                let x = 32768.0 + throttle * 30000.0 - brake * 28000.0;
                let y = 61000.0 - clutch * 52000.0;
                buf[0] = 1;
                buf[1..3].copy_from_slice(&(x as u16).to_le_bytes());
                buf[3..5].copy_from_slice(&(y as u16).to_le_bytes());
                Ok(5)
            }
            Model::Inverted => {
                let [t, b, c] = [
                    3900.0 - throttle * 3700.0,
                    3700.0 - brake * 2500.0,
                    4000.0 - clutch * 3600.0,
                ]
                .map(|v| v as u64);
                buf[..5].copy_from_slice(&(t | (b << 12) | (c << 24)).to_le_bytes()[..5]);
                Ok(5)
            }
        }
    }
    fn write(&mut self, _: &[u8]) -> Result<(), String> {
        unsupported()
    }
    fn get_feature(&mut self, _: &mut [u8]) -> Result<usize, String> {
        unsupported()
    }
    fn send_feature(&mut self, _: &[u8]) -> Result<(), String> {
        unsupported()
    }
}

struct Config(Arc<Mutex<[u8; 17]>>);

impl Transport for Config {
    fn read(&mut self, _: &mut [u8], _: i32) -> Result<usize, String> {
        unsupported()
    }
    fn write(&mut self, _: &[u8]) -> Result<(), String> {
        unsupported()
    }
    fn get_feature(&mut self, buf: &mut [u8]) -> Result<usize, String> {
        buf[..17].copy_from_slice(&*self.0.lock().unwrap());
        Ok(17)
    }
    fn send_feature(&mut self, data: &[u8]) -> Result<(), String> {
        if data[0] == 3 {
            self.0.lock().unwrap().copy_from_slice(data);
        }
        Ok(())
    }
}

struct SimulatedPorts {
    feet: Feet,
    config: Arc<Mutex<[u8; 17]>>,
}

impl Ports for SimulatedPorts {
    fn open(&mut self, plugin: &Plugin) -> Result<Option<Link>, String> {
        let device = DEVICES.iter().find(|d| d.2 == plugin.vendor_id);
        Ok(device.map(|(model, ..)| Link {
            input: Input::new(*model, self.feet.clone()),
            config: plugin
                .device_config
                .is_some()
                .then(|| Box::new(Config(self.config.clone())) as Box<dyn Transport>),
        }))
    }

    fn controllers(&mut self, known: &HashSet<String>) -> Result<Vec<Candidate>, String> {
        Ok(DEVICES
            .iter()
            .filter(|d| !known.contains(d.1))
            .map(
                |(model, name, vendor_id, product_id, report_descriptor)| Candidate {
                    name: (*name).into(),
                    vendor_id: *vendor_id,
                    product_id: *product_id,
                    place: Place {
                        path: (*name).into(),
                        usage_page: 1,
                        usage: 4,
                    },
                    axes: descriptor::axes(report_descriptor),
                    input: Input::new(*model, self.feet.clone()),
                },
            )
            .collect())
    }
}

pub fn opener() -> Opener {
    with_feet(match std::env::var_os("PITHOUSE_PEDALS") {
        Some(path) => Feet::File(path.into(), [0.0; 3]),
        None => Feet::Wave(Instant::now()),
    })
}

pub fn with_feet(feet: Feet) -> Opener {
    Box::new(SimulatedPorts {
        feet,
        config: Arc::new(Mutex::new(DEFAULT_CONFIG)),
    })
}
