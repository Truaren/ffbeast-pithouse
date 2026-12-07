//! Simulated FEEL-VR pedals, for tests and for `PITHOUSE_SIMULATE`.

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use super::{Link, Opener};
use crate::hid::Transport;

const DEFAULT_CONFIG: [u8; 17] = [3, 0, 0, 0, 0x40, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0x40];

fn unsupported<T>() -> Result<T, String> {
    Err("not supported".into())
}

struct Input(Instant);

impl Transport for Input {
    fn read(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String> {
        if timeout_ms == 0 {
            return Ok(0);
        }
        thread::sleep(Duration::from_millis(4));
        let t = self.0.elapsed().as_secs_f64();
        let wave = |phase: f64| ((t + phase).sin() + 1.0) / 2.0;
        let throttle = ((1.0 - wave(0.0)) * 16384.0) as u16;
        let brake = ((wave(2.0) * 16_777_215.0) as u32).to_le_bytes();
        let clutch = (wave(4.0) * 16384.0) as u16;
        buf[0] = 1;
        buf[1..3].copy_from_slice(&throttle.to_le_bytes());
        buf[3..6].copy_from_slice(&brake[..3]);
        buf[6] = 0;
        buf[7..9].copy_from_slice(&clutch.to_le_bytes());
        Ok(9)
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

/// Only the FEEL-VR pedals are "plugged in".
pub fn opener() -> Opener {
    let config = Arc::new(Mutex::new(DEFAULT_CONFIG));
    Box::new(move |plugin| {
        Ok((plugin.vendor_id == 0x0483).then(|| Link {
            input: Box::new(Input(Instant::now())),
            config: Some(Box::new(Config(config.clone()))),
        }))
    })
}
