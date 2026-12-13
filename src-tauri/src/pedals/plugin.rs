//! Pedal definitions. A definition is data (`pedals/<folder>/pedal.json`), not
//! code, so adding someone else's pedals cannot run anything on the machine.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Deserializer, Serialize};

pub const FILE_NAME: &str = "pedal.json";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PedalConfig {
    pub throtl_min: i32,
    pub throtl_max: i32,
    pub brake_min: i32,
    pub brake_max: i32,
    pub clutch_min: i32,
    pub clutch_max: i32,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
pub struct RawAxes {
    pub throttle: i32,
    pub brake: i32,
    pub clutch: i32,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
pub struct Telemetry {
    pub throttle: f64,
    pub brake: f64,
    pub clutch: f64,
}

/// Exact place of an axis in a report, from the description of the device.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Field {
    /// First bit of the report that belongs to the axis, counting the report ID.
    pub bit: usize,
    pub bits: u32,
    pub signed: bool,
    /// The report that contains it, if the device has several.
    pub report_id: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Axis {
    /// Position of the value in the input report, counting the report ID.
    pub offset: usize,
    /// Little-endian unsigned value of 1 to 3 bytes.
    pub bytes: usize,
    #[serde(default)]
    pub min: i32,
    pub max: i32,
    /// The raw value falls when the pedal is pressed.
    #[serde(default)]
    pub inverted: bool,
    /// Replaces `offset` and `bytes` for axes found by the setup.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field: Option<Field>,
}

impl Axis {
    pub fn from_field(field: Field, min: i32, max: i32) -> Self {
        Self {
            offset: 0,
            bytes: 0,
            min,
            max,
            inverted: false,
            field: Some(field),
        }
    }

    /// `None` if this report does not contain the axis. Only for axes with a
    /// [`Field`]; others depend on the layout in their definition.
    pub fn read(&self, report: &[u8]) -> Option<i32> {
        self.field.as_ref()?.read(report)
    }

    fn raw(&self, report: &[u8], shift: isize) -> i32 {
        let Some(at) = self.offset.checked_add_signed(shift) else {
            return 0;
        };
        match report.get(at..at + self.bytes) {
            Some(b) => b.iter().rev().fold(0, |acc, b| (acc << 8) | i32::from(*b)),
            None => 0,
        }
    }

    fn ratio(&self, raw: i32, min: i32, max: i32) -> f64 {
        let (lo, hi) = (min.min(max), min.max(max));
        if lo == hi {
            return 0.0;
        }
        let r = (f64::from(raw.clamp(lo, hi)) - f64::from(lo)) / (f64::from(hi) - f64::from(lo));
        if self.inverted {
            1.0 - r
        } else {
            r
        }
    }
}

impl Field {
    fn read(&self, report: &[u8]) -> Option<i32> {
        if self.report_id.is_some() && report.first().copied() != self.report_id {
            return None;
        }
        if !(1..=32).contains(&self.bits) {
            return None;
        }
        let end = self.bit.checked_add(self.bits as usize)?;
        let bytes = report.get(self.bit / 8..end.div_ceil(8))?;
        // At most 32 bits that start inside a byte, so 5 bytes
        let all = bytes
            .iter()
            .rev()
            .fold(0u64, |acc, b| (acc << 8) | u64::from(*b));
        let value = (all >> (self.bit % 8)) & ((1u64 << self.bits) - 1);
        let sign = 1u64 << (self.bits - 1);
        let value = if self.signed && value & sign != 0 {
            value as i64 - (1i64 << self.bits)
        } else {
            value as i64
        };
        i32::try_from(value).ok()
    }
}

/// Where axes move when the report does not start with the expected ID.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Numbered {
    pub id: u8,
    pub min_length: usize,
    pub shift_otherwise: isize,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IntType {
    I16,
    I32,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Slot {
    pub offset: usize,
    #[serde(rename = "type")]
    pub ty: IntType,
}

/// Calibration kept in the pedals themselves, in a HID feature report.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeviceConfig {
    pub report_id: u8,
    pub size: usize,
    pub throtl_min: Slot,
    pub throtl_max: Slot,
    pub brake_min: Slot,
    pub brake_max: Slot,
    pub clutch_min: Slot,
    pub clutch_max: Slot,
    /// Feature report that stores the calibration permanently.
    pub save: Vec<u8>,
}

impl DeviceConfig {
    fn slots(&self) -> [Slot; 6] {
        [
            self.throtl_min,
            self.throtl_max,
            self.brake_min,
            self.brake_max,
            self.clutch_min,
            self.clutch_max,
        ]
    }

    pub fn decode(&self, report: &[u8]) -> Result<PedalConfig, String> {
        if report.len() < self.size {
            return Err(format!(
                "Calibration report is too short: {} of {} bytes",
                report.len(),
                self.size
            ));
        }
        let [throtl_min, throtl_max, brake_min, brake_max, clutch_min, clutch_max] =
            self.slots().map(|s| {
                let b = &report[s.offset..];
                match s.ty {
                    IntType::I16 => i32::from(i16::from_le_bytes([b[0], b[1]])),
                    IntType::I32 => i32::from_le_bytes([b[0], b[1], b[2], b[3]]),
                }
            });
        Ok(PedalConfig {
            throtl_min,
            throtl_max,
            brake_min,
            brake_max,
            clutch_min,
            clutch_max,
        })
    }

    pub fn encode(&self, c: &PedalConfig) -> Result<Vec<u8>, String> {
        let mut out = vec![0u8; self.size];
        out[0] = self.report_id;
        let values = [
            c.throtl_min,
            c.throtl_max,
            c.brake_min,
            c.brake_max,
            c.clutch_min,
            c.clutch_max,
        ];
        for (slot, v) in self.slots().iter().zip(values) {
            match slot.ty {
                IntType::I16 => {
                    let v = i16::try_from(v)
                        .map_err(|_| format!("Calibration value {v} does not fit the device"))?;
                    out[slot.offset..slot.offset + 2].copy_from_slice(&v.to_le_bytes());
                }
                IntType::I32 => {
                    out[slot.offset..slot.offset + 4].copy_from_slice(&v.to_le_bytes());
                }
            }
        }
        Ok(out)
    }
}

fn usb_id<'de, D: Deserializer<'de>>(d: D) -> Result<u16, D::Error> {
    let s = String::deserialize(d)?;
    let hex = s.trim_start_matches("0x").trim_start_matches("0X");
    u16::from_str_radix(hex, 16)
        .map_err(|_| serde::de::Error::custom(format!("\"{s}\" is not a USB ID like 0x1209")))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Plugin {
    pub name: String,
    #[serde(deserialize_with = "usb_id")]
    pub vendor_id: u16,
    #[serde(deserialize_with = "usb_id")]
    pub product_id: u16,
    #[serde(default)]
    pub numbered_reports: Option<Numbered>,
    pub throttle: Option<Axis>,
    pub brake: Option<Axis>,
    pub clutch: Option<Axis>,
    /// Absent if the pedals cannot store a calibration; the app then keeps it.
    #[serde(default)]
    pub device_config: Option<DeviceConfig>,
    /// Which part of the device the setup found.
    #[serde(skip)]
    pub place: Option<Place>,
}

/// One USB device can show up as several controllers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    /// Changes when the device is plugged into another port.
    pub path: String,
    pub usage_page: u16,
    pub usage: u16,
}

/// Pedals that the user set up without a definition. Kept in `pedals.json`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub name: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub place: Place,
    pub throttle: Option<Axis>,
    pub brake: Option<Axis>,
    pub clutch: Option<Axis>,
}

impl Found {
    pub fn plugin(&self) -> Plugin {
        Plugin {
            name: self.name.clone(),
            vendor_id: self.vendor_id,
            product_id: self.product_id,
            numbered_reports: None,
            throttle: self.throttle.clone(),
            brake: self.brake.clone(),
            clutch: self.clutch.clone(),
            device_config: None,
            place: Some(self.place.clone()),
        }
    }
}

impl Plugin {
    pub fn parse(json: &str) -> Result<Self, String> {
        let p: Plugin = serde_json::from_str(json).map_err(|e| e.to_string())?;
        for axis in [&p.throttle, &p.brake, &p.clutch].into_iter().flatten() {
            if axis.field.is_some() {
                return Err("\"field\" cannot be used in a definition".into());
            }
            if !(1..=3).contains(&axis.bytes) {
                return Err("\"bytes\" must be 1, 2 or 3".into());
            }
            if axis.offset > 1024 {
                return Err("\"offset\" is too large".into());
            }
        }
        if let Some(c) = &p.device_config {
            let fits = c.slots().iter().all(|s| {
                let len = if s.ty == IntType::I16 { 2 } else { 4 };
                (1..=1024).contains(&s.offset) && s.offset + len <= c.size
            });
            if !fits || c.size > 1024 || c.save.is_empty() {
                return Err("\"deviceConfig\" does not fit its report".into());
            }
        }
        Ok(p)
    }

    pub fn defaults(&self) -> PedalConfig {
        let range = |a: &Option<Axis>| a.as_ref().map_or((0, 0), |a| (a.min, a.max));
        let (throtl_min, throtl_max) = range(&self.throttle);
        let (brake_min, brake_max) = range(&self.brake);
        let (clutch_min, clutch_max) = range(&self.clutch);
        PedalConfig {
            throtl_min,
            throtl_max,
            brake_min,
            brake_max,
            clutch_min,
            clutch_max,
        }
    }

    /// Updates the axes that the report contains.
    pub fn update(&self, axes: &mut RawAxes, report: &[u8]) {
        let shift = match &self.numbered_reports {
            Some(n) if report.len() < n.min_length || report.first() != Some(&n.id) => {
                n.shift_otherwise
            }
            _ => 0,
        };
        let read = |a: &Option<Axis>, value: &mut i32| {
            let Some(a) = a else {
                return;
            };
            if a.field.is_none() {
                *value = a.raw(report, shift);
            } else if let Some(v) = a.read(report) {
                *value = v;
            }
        };
        read(&self.throttle, &mut axes.throttle);
        read(&self.brake, &mut axes.brake);
        read(&self.clutch, &mut axes.clutch);
    }

    /// Pedal travel, 0 to 1. Pedals with their own calibration already report
    /// scaled values, so `config` only matters for the others.
    pub fn telemetry(&self, raw: &RawAxes, config: &PedalConfig) -> Telemetry {
        let c = if self.device_config.is_some() {
            self.defaults()
        } else {
            *config
        };
        let ratio =
            |a: &Option<Axis>, v, min, max| a.as_ref().map_or(0.0, |a| a.ratio(v, min, max));
        Telemetry {
            throttle: ratio(&self.throttle, raw.throttle, c.throtl_min, c.throtl_max),
            brake: ratio(&self.brake, raw.brake, c.brake_min, c.brake_max),
            clutch: ratio(&self.clutch, raw.clutch, c.clutch_min, c.clutch_max),
        }
    }
}

/// Loads every definition found in `dirs`, keyed by folder name. Later
/// directories win, so a user's copy overrides the bundled one.
pub fn load_all(dirs: &[&Path]) -> BTreeMap<String, Plugin> {
    let mut plugins = BTreeMap::new();
    for dir in dirs {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let file = entry.path().join(FILE_NAME);
            let Ok(json) = fs::read_to_string(&file) else {
                continue;
            };
            match Plugin::parse(&json) {
                Ok(p) => {
                    plugins.insert(entry.file_name().to_string_lossy().into_owned(), p);
                }
                Err(e) => log::warn!("ignoring {}: {e}", file.display()),
            }
        }
    }
    plugins
}

#[cfg(test)]
mod tests {
    use super::*;

    impl Plugin {
        fn raw(&self, report: &[u8]) -> RawAxes {
            let mut axes = RawAxes::default();
            self.update(&mut axes, report);
            axes
        }
    }

    fn bundled() -> BTreeMap<String, Plugin> {
        load_all(&[&Path::new(env!("CARGO_MANIFEST_DIR")).join("../pedals")])
    }

    #[test]
    fn bundled_definitions_load() {
        let all = bundled();
        let names: Vec<_> = all.keys().map(String::as_str).collect();
        assert_eq!(
            names,
            ["FEEL-VR Pedals Lite", "Logitech G920 Pedals", "Moza Pedals"]
        );
        assert!(all.contains_key(crate::pedals::DEFAULT_PLUGIN));
    }

    #[test]
    fn feel_vr_matches_old_plugin() {
        let p = &bundled()["FEEL-VR Pedals Lite"];
        assert_eq!((p.vendor_id, p.product_id), (0x0483, 0xA2EA));
        // Throttle 4096 (inverted), brake 0x800000, clutch 8192.
        let raw = p.raw(&[1, 0x00, 0x10, 0x00, 0x00, 0x80, 0, 0x00, 0x20]);
        assert_eq!(
            (raw.throttle, raw.brake, raw.clutch),
            (4096, 0x80_0000, 8192)
        );
        let t = p.telemetry(&raw, &p.defaults());
        assert_eq!((t.throttle, t.brake, t.clutch), (0.75, 0.5, 0.5));

        let c = PedalConfig {
            throtl_min: 100,
            throtl_max: 16000,
            brake_min: -5,
            brake_max: 16_777_216,
            clutch_min: 7,
            clutch_max: 16384,
        };
        let dc = p.device_config.as_ref().unwrap();
        let bytes = dc.encode(&c).unwrap();
        assert_eq!(
            bytes,
            [3, 100, 0, 0x80, 0x3E, 0xFB, 0xFF, 0xFF, 0xFF, 0, 0, 0, 1, 7, 0, 0, 0x40]
        );
        assert_eq!(dc.decode(&bytes).unwrap(), c);
        assert_eq!(dc.save, [2, 3, 0, 0, 0]);
        let too_big = PedalConfig {
            throtl_max: 40000,
            ..c
        };
        assert!(dc.encode(&too_big).is_err());
        assert!(dc.decode(&bytes[..10]).is_err());
    }

    #[test]
    fn g920_handles_both_report_layouts() {
        let p = &bundled()["Logitech G920 Pedals"];
        let mut numbered = [0u8; 14];
        numbered[0] = 1;
        numbered[8..14].copy_from_slice(&[0xFF, 0x0F, 0, 8, 1, 0]);
        let raw = p.raw(&numbered);
        assert_eq!((raw.throttle, raw.brake, raw.clutch), (4095, 2048, 1));

        let plain = [0, 0, 0, 0, 0xFF, 0x0F, 0, 8, 1, 0];
        assert_eq!(p.raw(&plain), raw);
    }

    #[test]
    fn software_calibration_is_applied() {
        let p = &bundled()["Moza Pedals"];
        let raw = p.raw(&[1, 0x00, 0x80, 0xFF, 0xFF, 9, 9]);
        assert_eq!((raw.throttle, raw.brake, raw.clutch), (32768, 65535, 0));
        let cfg = PedalConfig {
            throtl_min: 16384,
            throtl_max: 49152,
            ..p.defaults()
        };
        assert_eq!(p.telemetry(&raw, &cfg).throttle, 0.5);
    }

    #[test]
    fn truncated_reports_read_as_zero() {
        for p in bundled().values() {
            assert_eq!(p.raw(&[]), RawAxes::default());
            p.raw(&[1]);
        }
    }

    #[test]
    fn bad_definitions_are_rejected() {
        let ok = r#"{"name":"x","vendorId":"0x1","productId":"0x2","throttle":{"offset":1,"bytes":2,"max":10}}"#;
        assert!(Plugin::parse(ok).is_ok());
        assert!(Plugin::parse(&ok.replace("\"bytes\":2", "\"bytes\":9")).is_err());
        assert!(Plugin::parse(&ok.replace("0x1", "wat")).is_err());
        assert!(Plugin::parse(&ok.replace("offset", "ofset")).is_err());
    }
}
