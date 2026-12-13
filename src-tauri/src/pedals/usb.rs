//! Real pedals and controllers through hidapi.

use std::collections::HashSet;

use hidapi::{DeviceInfo, HidApi, MAX_REPORT_DESCRIPTOR_SIZE};

use super::descriptor;
use super::plugin::{Place, Plugin};
use super::scan::Candidate;
use super::{Link, Opener, Ports};
use crate::hid::Transport;

const GENERIC_DESKTOP: u16 = 0x01;
const SIMULATION: u16 = 0x02;

#[derive(Default)]
struct HidPorts {
    api: Option<HidApi>,
}

pub fn opener() -> Opener {
    Box::new(HidPorts::default())
}

fn is_controller(d: &DeviceInfo) -> bool {
    match d.usage_page() {
        // Joystick, game pad, multi-axis controller
        GENERIC_DESKTOP => matches!(d.usage(), 0x04 | 0x05 | 0x08),
        SIMULATION => true,
        _ => false,
    }
}

impl HidPorts {
    /// Lists the devices again. 0 stands for any ID.
    fn refreshed(&mut self, vendor_id: u16, product_id: u16) -> Result<&HidApi, String> {
        if self.api.is_none() {
            self.api = Some(HidApi::new().map_err(|e| e.to_string())?);
        }
        let api = self.api.as_mut().ok_or("USB is not available")?;
        api.reset_devices().map_err(|e| e.to_string())?;
        api.add_devices(vendor_id, product_id)
            .map_err(|e| e.to_string())?;
        Ok(api)
    }
}

impl Ports for HidPorts {
    fn open(&mut self, plugin: &Plugin) -> Result<Option<Link>, String> {
        let api = self.refreshed(plugin.vendor_id, plugin.product_id)?;
        let found: Vec<&DeviceInfo> = api.device_list().collect();
        let first = |test: &dyn Fn(&DeviceInfo) -> bool| found.iter().copied().find(|d| test(d));
        let input = match &plugin.place {
            Some(place) => first(&|d| d.path().to_string_lossy() == place.path).or_else(|| {
                first(&|d| (d.usage_page(), d.usage()) == (place.usage_page, place.usage))
            }),
            None => {
                first(&|d| d.usage_page() == GENERIC_DESKTOP).or_else(|| found.first().copied())
            }
        };
        let Some(input) = input else {
            return Ok(None);
        };
        let config = plugin.device_config.as_ref().and_then(|_| {
            first(&|d| d.usage_page() == 0xFF00).or_else(|| first(&|d| d.path() != input.path()))
        });
        let open = |d: &DeviceInfo| -> Result<Box<dyn Transport>, String> {
            let dev = d.open_device(api).map_err(|e| e.to_string())?;
            Ok(Box::new(dev))
        };
        Ok(Some(Link {
            input: open(input)?,
            config: config.and_then(|d| {
                open(d)
                    .map_err(|e| log::warn!("pedal calibration is not accessible: {e}"))
                    .ok()
            }),
        }))
    }

    fn controllers(&mut self, known: &HashSet<String>) -> Result<Vec<Candidate>, String> {
        let api = self.refreshed(0, 0)?;
        let mut added = Vec::new();
        for d in api.device_list().filter(|d| is_controller(d)) {
            let path = d.path().to_string_lossy().into_owned();
            if known.contains(&path) {
                continue;
            }
            let Ok(input) = d.open_device(api) else {
                continue;
            };
            let mut report = vec![0u8; MAX_REPORT_DESCRIPTOR_SIZE];
            let size = input.get_report_descriptor(&mut report).unwrap_or(0);
            let name = d.product_string().unwrap_or_default().trim();
            added.push(Candidate {
                name: if name.is_empty() {
                    format!("Controller {:04X}:{:04X}", d.vendor_id(), d.product_id())
                } else {
                    name.to_string()
                },
                vendor_id: d.vendor_id(),
                product_id: d.product_id(),
                place: Place {
                    path,
                    usage_page: d.usage_page(),
                    usage: d.usage(),
                },
                axes: descriptor::axes(&report[..size]),
                input: Box::new(input),
            });
        }
        Ok(added)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Shows what is connected: `cargo test -- --ignored --nocapture controllers`
    #[test]
    #[ignore = "depends on the hardware"]
    fn list_connected_controllers() {
        let mut ports = HidPorts::default();
        for c in ports.controllers(&HashSet::new()).unwrap() {
            println!(
                "{} {:04X}:{:04X} usage {}:{} axes {:?}",
                c.name, c.vendor_id, c.product_id, c.place.usage_page, c.place.usage, c.axes
            );
        }
    }
}
