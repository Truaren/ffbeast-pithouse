//! Minimal HID abstraction, so device logic can run against a real device or a
//! simulated one.

use hidapi::HidDevice;

pub trait Transport: Send {
    /// Reads one input report, including its report ID if the device uses
    /// numbered reports. Returns 0 on timeout.
    fn read(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String>;
    /// Writes an output report. `data[0]` is the report ID.
    fn write(&mut self, data: &[u8]) -> Result<(), String>;
    /// Reads a feature report. `buf[0]` selects the report ID.
    fn get_feature(&mut self, buf: &mut [u8]) -> Result<usize, String>;
    /// Writes a feature report. `data[0]` is the report ID.
    fn send_feature(&mut self, data: &[u8]) -> Result<(), String>;
}

impl Transport for HidDevice {
    fn read(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String> {
        self.read_timeout(buf, timeout_ms)
            .map_err(|e| e.to_string())
    }

    fn write(&mut self, data: &[u8]) -> Result<(), String> {
        HidDevice::write(self, data)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn get_feature(&mut self, buf: &mut [u8]) -> Result<usize, String> {
        self.get_feature_report(buf).map_err(|e| e.to_string())
    }

    fn send_feature(&mut self, data: &[u8]) -> Result<(), String> {
        self.send_feature_report(data).map_err(|e| e.to_string())
    }
}

/// Waits up to `timeout_ms` for a report, then drains everything queued and
/// leaves only the newest one in `buf`. Devices report at up to 1 kHz, so
/// reading a single report per tick would lag further and further behind.
pub fn read_latest(
    dev: &mut dyn Transport,
    buf: &mut [u8],
    timeout_ms: i32,
) -> Result<usize, String> {
    const MAX_DRAIN: usize = 256;
    let mut latest = dev.read(buf, timeout_ms)?;
    if latest == 0 {
        return Ok(0);
    }
    let mut next = vec![0u8; buf.len()];
    for _ in 0..MAX_DRAIN {
        let n = dev.read(&mut next, 0)?;
        if n == 0 {
            break;
        }
        buf[..n].copy_from_slice(&next[..n]);
        latest = n;
    }
    Ok(latest)
}
