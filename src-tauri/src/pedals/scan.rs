//! Listens to all game controllers while the setup is open. It only reads:
//! nothing is ever written to a device that has no definition.

use std::collections::{BTreeMap, HashSet};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use super::plugin::{Axis, Found, PedalConfig, Place, Plugin, RawAxes};
use super::Ports;
use crate::hid::Transport;

const LOOK_INTERVAL: Duration = Duration::from_millis(2500);
/// Reports handled per device and round, so a fast one cannot block the others.
const MAX_REPORTS: usize = 64;

/// A controller that was opened to look for pedals.
pub struct Candidate {
    pub name: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub place: Place,
    pub axes: Vec<Axis>,
    pub input: Box<dyn Transport>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScanAxis {
    pub min: i32,
    pub max: i32,
    /// `None` until the device has reported it.
    pub value: Option<i32>,
}

/// Which axis belongs to which pedal.
pub type Assignment = BTreeMap<&'static str, usize>;

#[derive(Debug, Clone, Serialize)]
pub struct ScanDevice {
    pub id: String,
    pub name: String,
    /// Set for pedals whose axes are known from a definition.
    pub plugin: Option<String>,
    /// The definition made by an earlier setup of this device.
    pub found: Option<String>,
    pub assigned: Assignment,
    pub axes: Vec<ScanAxis>,
}

/// What the user decided for one pedal.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Choice {
    pub axis: usize,
    pub inverted: bool,
    pub min: i32,
    pub max: i32,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Choices {
    pub throttle: Option<Choice>,
    pub brake: Option<Choice>,
    pub clutch: Option<Choice>,
}

struct Device {
    candidate: Candidate,
    plugin: Option<String>,
    fixed: Assignment,
    values: Vec<Option<i32>>,
    raw: RawAxes,
}

impl Device {
    fn take(&mut self, report: &[u8], plugins: &BTreeMap<String, Plugin>) {
        let definition = self.plugin.as_ref().and_then(|id| plugins.get(id));
        if let Some(p) = definition {
            p.update(&mut self.raw, report);
            for (pedal, axis) in &self.fixed {
                self.values[*axis] = Some(match *pedal {
                    "throttle" => self.raw.throttle,
                    "brake" => self.raw.brake,
                    _ => self.raw.clutch,
                });
            }
            return;
        }
        for (axis, value) in self.candidate.axes.iter().zip(&mut self.values) {
            if let Some(v) = axis.read(report) {
                *value = Some(v);
            }
        }
    }
}

pub struct Scan {
    devices: Vec<Device>,
    /// Devices without axes, so they are not opened again and again.
    ignored: HashSet<String>,
    look_at: Instant,
    /// Definition to use even if the app keeps its calibration.
    definition: Option<String>,
}

/// Stable for a model, unlike the path.
fn found_id(c: &Candidate) -> String {
    format!(
        "found:{:04x}:{:04x}:{:x}:{:x}",
        c.vendor_id, c.product_id, c.place.usage_page, c.place.usage
    )
}

pub fn pedals(p: &Plugin) -> [(&'static str, &Option<Axis>); 3] {
    [
        ("throttle", &p.throttle),
        ("brake", &p.brake),
        ("clutch", &p.clutch),
    ]
}

impl Scan {
    pub fn new(definition: Option<String>) -> Self {
        Self {
            definition,
            devices: Vec::new(),
            ignored: HashSet::new(),
            look_at: Instant::now(),
        }
    }

    pub fn poll(&mut self, ports: &mut dyn Ports, plugins: &BTreeMap<String, Plugin>) {
        if Instant::now() >= self.look_at {
            self.look(ports, plugins);
            self.look_at = Instant::now() + LOOK_INTERVAL;
        }
        let mut buf = [0u8; 1025];
        self.devices.retain_mut(|d| {
            for _ in 0..MAX_REPORTS {
                match d.candidate.input.read(&mut buf, 0) {
                    Ok(0) => break,
                    Ok(n) => d.take(&buf[..n], plugins),
                    Err(e) => {
                        log::info!("{} stopped: {e}", d.candidate.name);
                        return false;
                    }
                }
            }
            true
        });
    }

    fn look(&mut self, ports: &mut dyn Ports, plugins: &BTreeMap<String, Plugin>) {
        let mut known = self.ignored.clone();
        known.extend(self.devices.iter().map(|d| d.candidate.place.path.clone()));
        let added = match ports.controllers(&known) {
            Ok(added) => added,
            Err(e) => {
                log::warn!("cannot list the controllers: {e}");
                return;
            }
        };
        for mut candidate in added {
            let definition = plugins.iter().find(|(id, p)| {
                (p.device_config.is_some() || Some(*id) == self.definition.as_ref())
                    && p.place.is_none()
                    && (p.vendor_id, p.product_id) == (candidate.vendor_id, candidate.product_id)
            });
            let mut fixed = Assignment::new();
            if let Some((_, p)) = definition {
                candidate.axes.clear();
                for (pedal, axis) in pedals(p) {
                    if let Some(axis) = axis {
                        fixed.insert(pedal, candidate.axes.len());
                        candidate.axes.push(axis.clone());
                    }
                }
            }
            if candidate.axes.is_empty() {
                self.ignored.insert(candidate.place.path);
                continue;
            }
            self.devices.push(Device {
                values: vec![None; candidate.axes.len()],
                plugin: definition.map(|(id, _)| id.clone()),
                fixed,
                raw: RawAxes::default(),
                candidate,
            });
        }
    }

    pub fn snapshot(&self, plugins: &BTreeMap<String, Plugin>) -> Vec<ScanDevice> {
        self.devices
            .iter()
            .map(|d| {
                let c = &d.candidate;
                let id = found_id(c);
                let earlier = plugins.get(&id).filter(|_| d.plugin.is_none());
                let mut assigned = d.fixed.clone();
                for (pedal, axis) in earlier.map(pedals).into_iter().flatten() {
                    let same = |a: &Axis| axis.as_ref().is_some_and(|b| a.field == b.field);
                    if let Some(i) = c.axes.iter().position(same) {
                        assigned.insert(pedal, i);
                    }
                }
                let definition = d.plugin.as_ref().and_then(|id| plugins.get(id));
                ScanDevice {
                    id: c.place.path.clone(),
                    name: definition.map_or(&c.name, |p| &p.name).clone(),
                    plugin: d.plugin.clone(),
                    found: earlier.map(|_| id),
                    assigned,
                    axes: c
                        .axes
                        .iter()
                        .zip(&d.values)
                        .map(|(a, value)| ScanAxis {
                            min: a.min,
                            max: a.max,
                            value: *value,
                        })
                        .collect(),
                }
            })
            .collect()
    }

    /// Turns the decisions of the user into a definition and its calibration.
    pub fn choose(
        &self,
        device: &str,
        choices: &Choices,
    ) -> Result<(String, Found, PedalConfig), String> {
        let c = self
            .devices
            .iter()
            .find(|d| d.candidate.place.path == device && d.plugin.is_none())
            .map(|d| &d.candidate)
            .ok_or("The pedals are not connected anymore")?;
        let axis = |choice: &Option<Choice>| -> Result<Option<Axis>, String> {
            let Some(choice) = choice else {
                return Ok(None);
            };
            if choice.min >= choice.max {
                return Err("The range of a pedal is empty".into());
            }
            let axis = c.axes.get(choice.axis).ok_or("There is no such axis")?;
            Ok(Some(Axis {
                inverted: choice.inverted,
                ..axis.clone()
            }))
        };
        let found = Found {
            name: c.name.clone(),
            vendor_id: c.vendor_id,
            product_id: c.product_id,
            place: c.place.clone(),
            throttle: axis(&choices.throttle)?,
            brake: axis(&choices.brake)?,
            clutch: axis(&choices.clutch)?,
        };
        if found.throttle.is_none() && found.brake.is_none() && found.clutch.is_none() {
            return Err("No pedal was set up".into());
        }
        let range = |choice: &Option<Choice>| choice.map_or((0, 0), |c| (c.min, c.max));
        let (throtl_min, throtl_max) = range(&choices.throttle);
        let (brake_min, brake_max) = range(&choices.brake);
        let (clutch_min, clutch_max) = range(&choices.clutch);
        let config = PedalConfig {
            throtl_min,
            throtl_max,
            brake_min,
            brake_max,
            clutch_min,
            clutch_max,
        };
        Ok((found_id(c), found, config))
    }
}
