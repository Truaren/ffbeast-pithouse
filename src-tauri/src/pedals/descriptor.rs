//! Finds the axes of a game controller in its HID report descriptor, so pedals
//! work without a definition written by hand.

use std::collections::HashMap;

use super::plugin::{Axis, Field};

const MAX_AXES: usize = 16;
const GENERIC_DESKTOP: u32 = 0x01;
const SIMULATION: u32 = 0x02;

#[derive(Clone, Copy, Default)]
struct Global {
    page: u32,
    min: i64,
    /// Kept as sent: whether it is signed depends on the minimum.
    max: (u32, usize),
    bits: u32,
    count: u32,
    report_id: u8,
}

fn signed(value: u32, size: usize) -> i64 {
    match size {
        1 => i64::from(value as u8 as i8),
        2 => i64::from(value as u16 as i16),
        _ => i64::from(value as i32),
    }
}

/// X, Y, Z, Rx, Ry, Rz, sliders, dials and wheels, and the simulation controls
/// such as accelerator and brake. Not the hat switch, which is no axis.
fn is_axis(usage: u32) -> bool {
    let id = usage & 0xFFFF;
    match usage >> 16 {
        GENERIC_DESKTOP => (0x30..=0x38).contains(&id),
        SIMULATION => (0xB0..=0xD0).contains(&id),
        _ => false,
    }
}

pub fn axes(descriptor: &[u8]) -> Vec<Axis> {
    let mut found = Vec::new();
    let mut global = Global::default();
    let mut stack = Vec::new();
    let mut usages: Vec<u32> = Vec::new();
    let mut usage_min = None;
    // How many bits each report has so far
    let mut used: HashMap<u8, usize> = HashMap::new();

    let mut rest = descriptor;
    while let Some((&prefix, tail)) = rest.split_first() {
        if prefix == 0xFE {
            // Long items are reserved and have their own length.
            let len = tail.first().map_or(0, |n| usize::from(*n) + 2);
            rest = tail.get(len..).unwrap_or_default();
            continue;
        }
        let size = [0, 1, 2, 4][usize::from(prefix & 3)];
        let Some(data) = tail.get(..size) else {
            break;
        };
        rest = &tail[size..];
        let value = data
            .iter()
            .rev()
            .fold(0u32, |acc, b| (acc << 8) | u32::from(*b));
        let full_usage = |page: u32| {
            if size == 4 {
                value
            } else {
                (page << 16) | value
            }
        };

        match prefix & 0xFC {
            0x04 => global.page = value,
            0x14 => global.min = signed(value, size),
            0x24 => global.max = (value, size),
            0x74 => global.bits = value,
            0x84 => global.report_id = value as u8,
            0x94 => global.count = value,
            0xA4 => stack.push(global),
            0xB4 => global = stack.pop().unwrap_or(global),
            0x08 => usages.push(full_usage(global.page)),
            0x18 => usage_min = Some(full_usage(global.page)),
            0x28 => {
                if let Some(first) = usage_min.take() {
                    let last = full_usage(global.page);
                    usages.extend((first..=last).take(256));
                }
            }
            // Input
            0x80 => {
                // The report ID takes the first byte.
                let start = if global.report_id == 0 { 0 } else { 8 };
                let at = used.entry(global.report_id).or_insert(start);
                let (is_constant, is_variable) = (value & 1 != 0, value & 2 != 0);
                let max = if global.min < 0 {
                    signed(global.max.0, global.max.1)
                } else {
                    i64::from(global.max.0)
                };
                let range = i32::try_from(global.min).ok().zip(i32::try_from(max).ok());
                if let (false, true, Some((min, max)), 8..=32) =
                    (is_constant, is_variable, range, global.bits)
                {
                    for i in 0..global.count.min(256) as usize {
                        let usage = usages.get(i).or(usages.last()).copied().unwrap_or(0);
                        if is_axis(usage) && i64::from(max) - i64::from(min) >= 100 {
                            found.push(Axis::from_field(
                                Field {
                                    bit: *at + i * global.bits as usize,
                                    bits: global.bits,
                                    signed: min < 0,
                                    report_id: (global.report_id != 0).then_some(global.report_id),
                                },
                                min,
                                max,
                            ));
                        }
                    }
                }
                *at =
                    at.saturating_add((global.bits as usize).saturating_mul(global.count as usize));
            }
            _ => {}
        }
        // Local items are valid until the next main item.
        if prefix & 0x0C == 0 {
            usages.clear();
            usage_min = None;
        }
    }
    found.truncate(MAX_AXES);
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields(descriptor: &[u8]) -> Vec<(usize, u32, i32, i32, Option<u8>)> {
        axes(descriptor)
            .iter()
            .map(|a| {
                let f = a.field.as_ref().unwrap();
                (f.bit, f.bits, a.min, a.max, f.report_id)
            })
            .collect()
    }

    /// A joystick with a report ID, 12 buttons, padding, a hat and three axes.
    #[rustfmt::skip]
    const NUMBERED: &[u8] = &[
        0x05, 0x01, 0x09, 0x04, 0xA1, 0x01, 0x85, 0x01,
        0x05, 0x09, 0x19, 0x01, 0x29, 0x0C, 0x15, 0x00, 0x25, 0x01,
        0x75, 0x01, 0x95, 0x0C, 0x81, 0x02, // 12 buttons
        0x75, 0x04, 0x95, 0x01, 0x81, 0x03, // 4 bits of padding
        0x05, 0x01, 0x09, 0x39, 0x15, 0x00, 0x25, 0x07, 0x75, 0x08, 0x95, 0x01, 0x81, 0x42, // hat
        0x09, 0x30, 0x09, 0x31, 0x16, 0x01, 0x80, 0x26, 0xFF, 0x7F,
        0x75, 0x10, 0x95, 0x02, 0x81, 0x02, // X and Y, -32767 to 32767
        0x05, 0x02, 0x09, 0xC4, 0x15, 0x00, 0x27, 0xFF, 0xFF, 0x00, 0x00,
        0x95, 0x01, 0x81, 0x02, // accelerator, 0 to 65535
        0xC0,
    ];

    #[test]
    fn finds_axes_between_buttons_padding_and_hat() {
        assert_eq!(
            fields(NUMBERED),
            [
                (32, 16, -32767, 32767, Some(1)),
                (48, 16, -32767, 32767, Some(1)),
                (64, 16, 0, 65535, Some(1)),
            ]
        );
        let mut report = [0u8; 10];
        report[0] = 1;
        report[4..6].copy_from_slice(&(-5000i16).to_le_bytes());
        report[8..10].copy_from_slice(&60000u16.to_le_bytes());
        let all = axes(NUMBERED);
        assert_eq!(all[0].read(&report), Some(-5000));
        assert_eq!(all[2].read(&report), Some(60000));
        // Another report of the same device says nothing about them.
        report[0] = 2;
        assert_eq!(all[0].read(&report), None);
        assert_eq!(all[2].read(&report[..9]), None);
    }

    #[test]
    fn reads_packed_axes_without_report_id() {
        // Three axes of 10 bits. The maximum is sent as 0xFFFF in two bytes in
        // many devices, which is not -1.
        let packed = [
            0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x32, 0x15, 0x00, 0x26, 0xFF, 0x03, 0x75,
            0x0A, 0x95, 0x03, 0x81, 0x02,
        ];
        let all = axes(&packed);
        assert_eq!(all.len(), 3);
        // 1023, 1, 512
        let bits: u32 = 1023 | (1 << 10) | (512 << 20);
        let report = bits.to_le_bytes();
        let values: Vec<_> = all.iter().map(|a| a.read(&report).unwrap()).collect();
        assert_eq!(values, [1023, 1, 512]);

        let wide = [
            0x05, 0x01, 0x09, 0x30, 0x15, 0x00, 0x26, 0xFF, 0xFF, 0x75, 0x10, 0x95, 0x01, 0x81,
            0x02,
        ];
        assert_eq!(fields(&wide), [(0, 16, 0, 65535, None)]);
    }

    #[test]
    fn survives_nonsense() {
        for end in 0..NUMBERED.len() {
            axes(&NUMBERED[..end]);
        }
        axes(&[0xFE, 0xFF, 0x00]);
        axes(&[
            0xB4, 0x97, 0xFF, 0xFF, 0xFF, 0xFF, 0x77, 0xFF, 0xFF, 0xFF, 0xFF, 0x81, 0x02, 0x81,
            0x02,
        ]);
        assert!(
            axes(&[0x05, 0x09, 0x19, 0x01, 0x29, 0x20, 0x75, 0x01, 0x95, 0x20, 0x81, 0x02])
                .is_empty()
        );
    }
}
