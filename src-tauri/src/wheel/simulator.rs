//! A wheel that exists only in memory. Used by tests and, in debug builds,
//! when `PITHOUSE_SIMULATE` is set, to work on the app without hardware.

use std::time::{Duration, Instant};

use super::protocol::*;
use crate::hid::Transport;

pub struct SimulatedWheel {
    effects: [u8; PAYLOAD],
    hardware: [u8; PAYLOAD],
    gpio: [u8; PAYLOAD],
    adc: [u8; PAYLOAD],
    started: Instant,
    last_report: Instant,
    gone: bool,
}

impl SimulatedWheel {
    pub fn new() -> Self {
        let mut effects = [0u8; PAYLOAD];
        effects[0..2].copy_from_slice(&900u16.to_le_bytes());
        effects[6] = 80; // total effect strength
        effects[8] = 10; // soft stop range
        effects[9] = 100; // soft stop strength
        effects[10] = 1; // constant force direction
        effects[11..14].copy_from_slice(&[100, 100, 100]);
        effects[14] = 5; // dynamic dampening

        let mut hardware = [0u8; PAYLOAD];
        hardware[0..2].copy_from_slice(&10000u16.to_le_bytes()); // CPR
        hardware[2..4].copy_from_slice(&100u16.to_le_bytes()); // I gain
        hardware[4..17].copy_from_slice(&[10, 1, 0, 2, 5, 100, 35, 10, 0, 4, 1, 1, 15]);

        let mut adc = [0u8; PAYLOAD];
        for axis in 0..3 {
            adc[6 + axis * 2..8 + axis * 2].copy_from_slice(&32767u16.to_le_bytes());
            adc[18 + axis] = 100; // button high threshold
        }

        Self {
            effects,
            hardware,
            gpio: [0u8; PAYLOAD],
            adc,
            started: Instant::now(),
            last_report: Instant::now(),
            gone: false,
        }
    }

    /// Where a settings field lives in the feature reports.
    fn slot(&mut self, field: u8, index: usize) -> Option<&mut [u8]> {
        let (block, at, len) = match field {
            0 => (&mut self.effects, 10, 1),
            1..=3 => (&mut self.effects, 10 + field as usize, 1),
            4 => (&mut self.effects, 6, 1),
            5 => (&mut self.effects, 0, 2),
            6 => (&mut self.effects, 9, 1),
            7 => (&mut self.effects, 8, 1),
            8 => (&mut self.effects, 2, 2),
            9 => (&mut self.effects, 4, 2),
            10 => (&mut self.effects, 14, 2),
            43 => (&mut self.effects, 7, 1),
            11..=13 => (&mut self.hardware, field as usize - 6, 1),
            15..=23 => (&mut self.hardware, field as usize - 7, 1),
            24 => (&mut self.hardware, 0, 2),
            25 => (&mut self.hardware, 4, 1),
            26 => (&mut self.hardware, 2, 2),
            27 => (&mut self.gpio, 0, 1),
            28 => (&mut self.gpio, 1 + index, 1),
            29 => (&mut self.gpio, 11 + index, 1),
            30..=33 => (&mut self.gpio, field as usize + 13, 1),
            34 => (&mut self.adc, index * 2, 2),
            35 => (&mut self.adc, 6 + index * 2, 2),
            36 => (&mut self.adc, 15 + index, 1),
            37 => (&mut self.adc, 18 + index, 1),
            38 => (&mut self.adc, 12 + index, 1),
            39 => (&mut self.adc, 21 + index, 1),
            _ => return None,
        };
        Some(&mut block[at..at + len])
    }
}

impl Transport for SimulatedWheel {
    fn read(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String> {
        if self.gone {
            return Err("simulated wheel rebooted".into());
        }
        let period = Duration::from_millis(4);
        if self.last_report.elapsed() < period {
            if timeout_ms == 0 {
                return Ok(0);
            }
            std::thread::sleep(period.saturating_sub(self.last_report.elapsed()));
        }
        self.last_report = Instant::now();

        let t = self.started.elapsed().as_secs_f64();
        let position = (t * 0.8).sin() * 6000.0;
        let torque = (t * 1.7).sin() * 4500.0;
        buf[..REPORT].fill(0);
        buf[..6].copy_from_slice(&[REPORT_GENERIC, 0, 26, 1, 1, 1]);
        buf[6..8].copy_from_slice(&(position as i16).to_le_bytes());
        buf[8..10].copy_from_slice(&(torque as i16).to_le_bytes());
        Ok(REPORT)
    }

    fn write(&mut self, data: &[u8]) -> Result<(), String> {
        match data[1] {
            DATA_SETTING => {
                let (field, index) = (data[2], data[3] as usize);
                if let Some(slot) = self.slot(field, index) {
                    let len = slot.len();
                    slot.copy_from_slice(&data[4..4 + len]);
                }
            }
            0x01..=0x03 | DATA_ACTIVATION => self.gone = true,
            _ => {}
        }
        Ok(())
    }

    fn get_feature(&mut self, buf: &mut [u8]) -> Result<usize, String> {
        let mut license = [0u8; PAYLOAD];
        license[..4].copy_from_slice(&[0, 26, 1, 1]);
        license[16..28].copy_from_slice(b"SIMULATEDDEV");
        license[28] = 1;
        let payload = match buf[0] {
            REPORT_EFFECTS => &self.effects,
            REPORT_HARDWARE => &self.hardware,
            REPORT_GPIO => &self.gpio,
            REPORT_ADC => &self.adc,
            REPORT_LICENSE => &license,
            id => return Err(format!("unknown feature report {id:#04x}")),
        };
        buf[1..REPORT].copy_from_slice(payload);
        Ok(REPORT)
    }

    fn send_feature(&mut self, _data: &[u8]) -> Result<(), String> {
        Err("not supported".into())
    }
}

/// Opens a simulated wheel, every time one is asked for.
pub fn opener() -> super::Opener {
    Box::new(|| Ok(Some(Box::new(SimulatedWheel::new()) as Box<dyn Transport>)))
}
