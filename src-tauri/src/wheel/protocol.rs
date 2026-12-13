//! FFBeast wheel wire protocol, firmware RC.26.1.1.
//!
//! Follows `wheel_api.h` from the official API. `DynamicDampeningStrength`
//! (field 10) is missing from the 26.1.1 header but is present in the official
//! setup app of the same version and documented for 24.1.5, so it is kept.

use serde::{Deserialize, Serialize};

pub const VID: u16 = 1115;
pub const PID: u16 = 22999;
/// Usage page of the vendor interface (interface 0).
pub const VENDOR_USAGE_PAGE: u16 = 0xFF72;

/// Payload size of every report, without the report ID.
pub const PAYLOAD: usize = 64;
/// Report size on the wire: report ID + payload.
pub const REPORT: usize = PAYLOAD + 1;

pub const REPORT_HARDWARE: u8 = 0x21;
pub const REPORT_EFFECTS: u8 = 0x22;
pub const REPORT_LICENSE: u8 = 0x25;
pub const REPORT_GPIO: u8 = 0xA1;
pub const REPORT_ADC: u8 = 0xA2;
pub const REPORT_GENERIC: u8 = 0xA3;

pub const DATA_ACTIVATION: u8 = 0x13;
pub const DATA_SETTING: u8 = 0x14;

pub const FIELD_MOTION_RANGE: u8 = 5;

const RAW_FULL_SCALE: f64 = 10_000.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Command {
    Reboot,
    SaveAndReboot,
    Dfu,
    ResetCenter,
}

impl Command {
    pub fn code(self) -> u8 {
        match self {
            Command::Reboot => 0x01,
            Command::SaveAndReboot => 0x02,
            Command::Dfu => 0x03,
            Command::ResetCenter => 0x04,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Wire {
    I8,
    U8,
    U16,
}

/// Wire type and element count of a settings field, or `None` if the firmware
/// has no such field.
fn field_spec(field: u8) -> Option<(Wire, u8)> {
    Some(match field {
        0 | 21 | 22 => (Wire::I8, 1),
        5 | 8 | 9 | 10 | 24 | 26 => (Wire::U16, 1),
        1..=4 | 6 | 7 | 11..=13 | 15..=20 | 23 | 25 | 27 | 30..=33 | 41 | 43 => (Wire::U8, 1),
        28 => (Wire::U8, 10),
        29 => (Wire::U8, 32),
        34 | 35 => (Wire::U16, 3),
        36..=39 => (Wire::U8, 3),
        _ => return None,
    })
}

/// Name of a settings field, for the log.
pub fn field_name(field: u8) -> &'static str {
    match field {
        0 => "DirectXConstantDirection",
        1 => "DirectXSpringStrength",
        2 => "DirectXConstantStrength",
        3 => "DirectXPeriodicStrength",
        4 => "TotalEffectStrength",
        5 => "MotionRange",
        6 => "SoftStopStrength",
        7 => "SoftStopRange",
        8 => "StaticDampening",
        9 => "SoftStopDampening",
        10 => "DynamicDampening",
        11 => "ForceEnabled",
        12 => "DebugTorque",
        13 => "AmplifierGain",
        15 => "CalibrationMagnitude",
        16 => "CalibrationSpeed",
        17 => "PowerLimit",
        18 => "BrakingLimit",
        19 => "PositionSmoothing",
        20 => "SpeedBufferSize",
        21 => "EncoderDirection",
        22 => "ForceDirection",
        23 => "PolePairs",
        24 => "EncoderCPR",
        25 => "PGain",
        26 => "IGain",
        27 => "ExtensionMode",
        28 => "PinMode",
        29 => "ButtonMode",
        30 => "SpiMode",
        31 => "SpiLatchMode",
        32 => "SpiLatchDelay",
        33 => "SpiClkPulseLength",
        34 => "AdcMinDeadZone",
        35 => "AdcMaxDeadZone",
        36 => "AdcToButtonLow",
        37 => "AdcToButtonHigh",
        38 => "AdcSmoothing",
        39 => "AdcInvert",
        41 => "ResetCenterOnZ0",
        43 => "IntegratedSpringStrength",
        _ => "Unknown",
    }
}

/// `MotionRange=900, PinMode[3]=2`, for the log.
pub fn describe_writes(writes: &[SettingWrite]) -> String {
    writes
        .iter()
        .map(|w| {
            let indexed = field_spec(w.field).is_some_and(|(_, len)| len > 1);
            if indexed {
                format!("{}[{}]={}", field_name(w.field), w.index, w.value)
            } else {
                format!("{}={}", field_name(w.field), w.value)
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

impl License {
    /// `26.1.1 (type 1), PRO, ID 3A1F0C22-...`, for the log.
    pub fn describe(&self) -> String {
        let v = &self.firmware_version;
        format!(
            "firmware {}.{}.{} (type {}), {}, ID {}",
            v.major,
            v.minor,
            v.patch,
            v.release_type,
            if self.is_registered { "PRO" } else { "free" },
            self.device_id
                .iter()
                .map(|p| format!("{p:08X}"))
                .collect::<Vec<_>>()
                .join("-")
        )
    }
}

impl DeviceSettings {
    /// The settings that matter most when something feels wrong.
    pub fn summary(&self) -> String {
        let (e, h) = (&self.effects, &self.hardware);
        format!(
            "range {}°, effects {}%, power {}%, forces {}, braking {}%, smoothing {}%, \
             encoder {} CPR dir {}, force dir {}, pole pairs {}, P {} I {}, extension {}",
            e.motion_range,
            e.total_effect_strength,
            h.power_limit,
            if h.force_enabled == 1 { "on" } else { "off" },
            h.braking_limit,
            h.position_smoothing,
            h.encoder_cpr,
            h.encoder_direction,
            h.force_direction,
            h.pole_pairs,
            h.proportional_gain,
            h.integral_gain,
            self.gpio.extension_mode,
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct SettingWrite {
    pub field: u8,
    #[serde(default)]
    pub index: u8,
    pub value: i32,
}

fn generic(data: u8) -> [u8; REPORT] {
    let mut r = [0u8; REPORT];
    r[0] = REPORT_GENERIC;
    r[1] = data;
    r
}

pub fn encode_command(cmd: Command) -> [u8; REPORT] {
    generic(cmd.code())
}

/// Encodes one settings field. Values that do not fit the wire type are
/// rejected instead of clamped: a motion range of 900 sent to an 8-bit field
/// is a bug in the caller, not something to round to 255.
pub fn encode_setting(w: SettingWrite) -> Result<[u8; REPORT], String> {
    let (wire, len) =
        field_spec(w.field).ok_or_else(|| format!("Unknown settings field {}", w.field))?;
    if w.index >= len {
        return Err(format!(
            "Index {} is out of range for settings field {}",
            w.index, w.field
        ));
    }
    let out_of_range = || format!("Value {} does not fit settings field {}", w.value, w.field);
    let mut r = generic(DATA_SETTING);
    r[2] = w.field;
    r[3] = w.index;
    match wire {
        Wire::I8 => r[4] = i8::try_from(w.value).map_err(|_| out_of_range())? as u8,
        Wire::U8 => r[4] = u8::try_from(w.value).map_err(|_| out_of_range())?,
        Wire::U16 => {
            let v = u16::try_from(w.value).map_err(|_| out_of_range())?;
            r[4..6].copy_from_slice(&v.to_le_bytes());
        }
    }
    Ok(r)
}

/// Encodes an activation key of the form `XXXXXXXX-XXXXXXXX-XXXXXXXX` (hex).
pub fn encode_activation(key: &str) -> Result<[u8; REPORT], String> {
    let parts: Vec<&str> = key.trim().split('-').collect();
    if parts.len() != 3 {
        return Err("The key must have three parts separated by \"-\"".into());
    }
    let mut r = generic(DATA_ACTIVATION);
    for (i, part) in parts.iter().enumerate() {
        if part.len() != 8 || !part.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(format!("Part {} of the key is not 8 hex digits", i + 1));
        }
        let v = u32::from_str_radix(part, 16).map_err(|e| e.to_string())?;
        let at = 2 + i * 4;
        r[at..at + 4].copy_from_slice(&v.to_le_bytes());
    }
    Ok(r)
}

/// Sequential reader for packed little-endian structs.
struct Reader<'a> {
    buf: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn new(buf: &'a [u8]) -> Self {
        Self { buf, at: 0 }
    }
    fn take<const N: usize>(&mut self) -> [u8; N] {
        let mut out = [0u8; N];
        out.copy_from_slice(&self.buf[self.at..self.at + N]);
        self.at += N;
        out
    }
    fn u8(&mut self) -> u8 {
        self.take::<1>()[0]
    }
    fn i8(&mut self) -> i8 {
        self.u8() as i8
    }
    fn u16(&mut self) -> u16 {
        u16::from_le_bytes(self.take())
    }
    fn i16(&mut self) -> i16 {
        i16::from_le_bytes(self.take())
    }
    fn u32(&mut self) -> u32 {
        u32::from_le_bytes(self.take())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FirmwareVersion {
    #[serde(rename = "releaseType")]
    pub release_type: u8,
    pub major: u8,
    pub minor: u8,
    pub patch: u8,
}

impl FirmwareVersion {
    fn read(r: &mut Reader) -> Self {
        Self {
            release_type: r.u8(),
            major: r.u8(),
            minor: r.u8(),
            patch: r.u8(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct License {
    pub firmware_version: FirmwareVersion,
    pub device_id: [u32; 3],
    pub is_registered: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectSettings {
    pub motion_range: u16,
    pub static_dampening_strength: u16,
    pub soft_stop_dampening_strength: u16,
    pub total_effect_strength: u8,
    pub integrated_spring_strength: u8,
    pub soft_stop_range: u8,
    pub soft_stop_strength: u8,
    pub direct_x_constant_direction: i8,
    pub direct_x_spring_strength: u8,
    pub direct_x_constant_strength: u8,
    pub direct_x_periodic_strength: u8,
    pub dynamic_dampening_strength: u16,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareSettings {
    #[serde(rename = "encoderCPR")]
    pub encoder_cpr: u16,
    pub integral_gain: u16,
    pub proportional_gain: u8,
    pub force_enabled: u8,
    pub debug_torque: u8,
    pub amplifier_gain: u8,
    pub calibration_magnitude: u8,
    pub calibration_speed: u8,
    pub power_limit: u8,
    pub braking_limit: u8,
    pub position_smoothing: u8,
    pub speed_buffer_size: u8,
    pub encoder_direction: i8,
    pub force_direction: i8,
    pub pole_pairs: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdcSettings {
    pub r_axis_min: [u16; 3],
    pub r_axis_max: [u16; 3],
    pub r_axis_smoothing: [u8; 3],
    pub r_axis_to_button_low: [u8; 3],
    pub r_axis_to_button_high: [u8; 3],
    pub r_axis_invert: [u8; 3],
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GpioSettings {
    pub extension_mode: u8,
    pub pin_mode: [u8; 10],
    pub button_mode: [u8; 32],
    pub spi_mode: u8,
    pub spi_latch_mode: u8,
    pub spi_latch_delay: u8,
    pub spi_clk_pulse_length: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DeviceSettings {
    pub effects: EffectSettings,
    pub hardware: HardwareSettings,
    pub adc: AdcSettings,
    pub gpio: GpioSettings,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceState {
    pub is_registered: bool,
    /// Raw position, -10000..=10000.
    pub position: i16,
    /// Raw torque, -10000..=10000.
    pub torque: i16,
    pub position_degrees: f64,
}

pub fn decode_effects(p: &[u8; PAYLOAD]) -> EffectSettings {
    let mut r = Reader::new(p);
    EffectSettings {
        motion_range: r.u16(),
        static_dampening_strength: r.u16(),
        soft_stop_dampening_strength: r.u16(),
        total_effect_strength: r.u8(),
        integrated_spring_strength: r.u8(),
        soft_stop_range: r.u8(),
        soft_stop_strength: r.u8(),
        direct_x_constant_direction: r.i8(),
        direct_x_spring_strength: r.u8(),
        direct_x_constant_strength: r.u8(),
        direct_x_periodic_strength: r.u8(),
        dynamic_dampening_strength: r.u16(),
    }
}

pub fn decode_hardware(p: &[u8; PAYLOAD]) -> HardwareSettings {
    let mut r = Reader::new(p);
    HardwareSettings {
        encoder_cpr: r.u16(),
        integral_gain: r.u16(),
        proportional_gain: r.u8(),
        force_enabled: r.u8(),
        debug_torque: r.u8(),
        amplifier_gain: r.u8(),
        calibration_magnitude: r.u8(),
        calibration_speed: r.u8(),
        power_limit: r.u8(),
        braking_limit: r.u8(),
        position_smoothing: r.u8(),
        speed_buffer_size: r.u8(),
        encoder_direction: r.i8(),
        force_direction: r.i8(),
        pole_pairs: r.u8(),
    }
}

pub fn decode_adc(p: &[u8; PAYLOAD]) -> AdcSettings {
    let mut r = Reader::new(p);
    AdcSettings {
        r_axis_min: std::array::from_fn(|_| r.u16()),
        r_axis_max: std::array::from_fn(|_| r.u16()),
        r_axis_smoothing: r.take(),
        r_axis_to_button_low: r.take(),
        r_axis_to_button_high: r.take(),
        r_axis_invert: r.take(),
    }
}

pub fn decode_gpio(p: &[u8; PAYLOAD]) -> GpioSettings {
    let mut r = Reader::new(p);
    GpioSettings {
        extension_mode: r.u8(),
        pin_mode: r.take(),
        button_mode: r.take(),
        spi_mode: r.u8(),
        spi_latch_mode: r.u8(),
        spi_latch_delay: r.u8(),
        spi_clk_pulse_length: r.u8(),
    }
}

pub fn decode_license(p: &[u8; PAYLOAD]) -> License {
    let mut r = Reader::new(p);
    let firmware_version = FirmwareVersion::read(&mut r);
    // The serial key is skipped on purpose: nothing in the UI needs it.
    let _serial: [u8; 12] = r.take();
    License {
        firmware_version,
        device_id: std::array::from_fn(|_| r.u32()),
        is_registered: r.u8() == 1,
    }
}

/// Decodes a state input report (with its report ID). Returns `None` for other
/// or truncated reports.
pub fn decode_state(report: &[u8], motion_range: u16) -> Option<DeviceState> {
    if report.len() < 10 || report[0] != REPORT_GENERIC {
        return None;
    }
    let mut r = Reader::new(&report[1..]);
    let _version = FirmwareVersion::read(&mut r);
    let is_registered = r.u8() == 1;
    let position = r.i16();
    let torque = r.i16();
    Some(DeviceState {
        is_registered,
        position,
        torque,
        position_degrees: f64::from(position) * f64::from(motion_range) / (2.0 * RAW_FULL_SCALE),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `(name, id, C type)` of `SettingsFieldEnum` in `wheel_api.h`, with types
    /// taken from the settings structs of the same header.
    const HEADER_FIELDS: &[(&str, u8, &str)] = &[
        ("DIRECT_X_CONSTANT_DIRECTION", 0, "i8"),
        ("DIRECT_X_SPRING_STRENGTH", 1, "u8"),
        ("DIRECT_X_CONSTANT_STRENGTH", 2, "u8"),
        ("DIRECT_X_PERIODIC_STRENGTH", 3, "u8"),
        ("TOTAL_EFFECT_STRENGTH", 4, "u8"),
        ("MOTION_RANGE", 5, "u16"),
        ("SOFT_STOP_STRENGTH", 6, "u8"),
        ("SOFT_STOP_RANGE", 7, "u8"),
        ("STATIC_DAMPENING_STRENGTH", 8, "u16"),
        ("SOFT_STOP_DAMPENING_STRENGTH", 9, "u16"),
        ("DYNAMIC_DAMPENING_STRENGTH", 10, "u16"),
        ("FORCE_ENABLED", 11, "u8"),
        ("DEBUG_TORQUE", 12, "u8"),
        ("AMPLIFIER_GAIN", 13, "u8"),
        ("CALIBRATION_MAGNITUDE", 15, "u8"),
        ("CALIBRATION_SPEED", 16, "u8"),
        ("POWER_LIMIT", 17, "u8"),
        ("BRAKING_LIMIT", 18, "u8"),
        ("POSITION_SMOOTHING", 19, "u8"),
        ("SPEED_BUFFER_SIZE", 20, "u8"),
        ("ENCODER_DIRECTION", 21, "i8"),
        ("FORCE_DIRECTION", 22, "i8"),
        ("POLE_PAIRS", 23, "u8"),
        ("ENCODER_CPR", 24, "u16"),
        ("P_GAIN", 25, "u8"),
        ("I_GAIN", 26, "u16"),
        ("EXTENSION_MODE", 27, "u8"),
        ("PIN_MODE", 28, "u8"),
        ("BUTTON_MODE", 29, "u8"),
        ("SPI_MODE", 30, "u8"),
        ("SPI_LATCH_MODE", 31, "u8"),
        ("SPI_LATCH_DELAY", 32, "u8"),
        ("SPI_CLK_PULSE_LENGTH", 33, "u8"),
        ("ADC_MIN_DEAD_ZONE", 34, "u16"),
        ("ADC_MAX_DEAD_ZONE", 35, "u16"),
        ("ADC_TO_BUTTON_LOW", 36, "u8"),
        ("ADC_TO_BUTTON_HIGH", 37, "u8"),
        ("ADC_SMOOTHING", 38, "u8"),
        ("ADC_INVERT", 39, "u8"),
        ("RESET_CENTER_ON_Z0", 41, "u8"),
        ("INTEGRATED_SPRING_STRENGTH", 43, "u8"),
    ];

    fn set(field: u8, index: u8, value: i32) -> Result<[u8; REPORT], String> {
        encode_setting(SettingWrite {
            field,
            index,
            value,
        })
    }

    #[test]
    fn field_types_match_header() {
        for (name, id, ty) in HEADER_FIELDS {
            let camel: String = name
                .split('_')
                .map(|w| w[..1].to_string() + &w[1..].to_lowercase())
                .collect();
            let logged = field_name(*id).to_lowercase();
            assert!(
                camel
                    .to_lowercase()
                    .contains(&logged.replace("dampening", ""))
                    || camel.to_lowercase().replace("strength", "") == logged,
                "{name} is logged as {}",
                field_name(*id)
            );
            let (wire, _) = field_spec(*id).unwrap_or_else(|| panic!("{name} missing"));
            let expected = match *ty {
                "i8" => Wire::I8,
                "u8" => Wire::U8,
                _ => Wire::U16,
            };
            assert_eq!(wire, expected, "{name}");
        }
        let known = (0..=255u8).filter(|f| field_spec(*f).is_some()).count();
        assert_eq!(known, HEADER_FIELDS.len());
    }

    #[test]
    fn setting_layout() {
        let r = set(5, 0, 900).unwrap();
        assert_eq!(&r[..7], &[0xA3, 0x14, 5, 0, 0x84, 0x03, 0]);
        let r = set(22, 0, -1).unwrap();
        assert_eq!(&r[..6], &[0xA3, 0x14, 22, 0, 0xFF, 0]);
        let r = set(29, 31, 2).unwrap();
        assert_eq!(&r[..6], &[0xA3, 0x14, 29, 31, 2, 0]);
    }

    #[test]
    fn rejects_bad_settings() {
        assert!(set(19, 0, 900).is_err(), "motion range into an 8-bit field");
        assert!(set(14, 0, 1).is_err(), "unknown field");
        assert!(set(28, 10, 1).is_err(), "pin index");
        assert!(set(5, 0, -1).is_err(), "negative into unsigned");
        assert!(set(5, 1, 900).is_err(), "index on a scalar");
    }

    #[test]
    fn commands() {
        for (cmd, code) in [
            (Command::Reboot, 1),
            (Command::SaveAndReboot, 2),
            (Command::Dfu, 3),
            (Command::ResetCenter, 4),
        ] {
            let r = encode_command(cmd);
            assert_eq!((r[0], r[1]), (0xA3, code));
            assert!(r[2..].iter().all(|b| *b == 0));
        }
    }

    #[test]
    fn activation() {
        let r = encode_activation("01234567-89ABCDEF-deadbeef").unwrap();
        assert_eq!(
            &r[..14],
            &[0xA3, 0x13, 0x67, 0x45, 0x23, 0x01, 0xEF, 0xCD, 0xAB, 0x89, 0xEF, 0xBE, 0xAD, 0xDE]
        );
        assert!(encode_activation("01234567-89ABCDEF").is_err());
        assert!(encode_activation("0123456Z-89ABCDEF-deadbeef").is_err());
        assert!(encode_activation("+1234567-89ABCDEF-deadbeef").is_err());
    }

    /// Payload whose byte `i` has the value `i`, so offsets are visible.
    fn ramp() -> [u8; PAYLOAD] {
        std::array::from_fn(|i| i as u8)
    }

    #[test]
    fn decode_offsets_match_header() {
        let e = decode_effects(&ramp());
        assert_eq!(e.motion_range, 0x0100);
        assert_eq!(e.total_effect_strength, 6);
        assert_eq!(e.direct_x_periodic_strength, 13);
        assert_eq!(e.dynamic_dampening_strength, 0x0F0E);

        let h = decode_hardware(&ramp());
        assert_eq!(h.encoder_cpr, 0x0100);
        assert_eq!(h.proportional_gain, 4);
        assert_eq!(h.power_limit, 10);
        assert_eq!(h.pole_pairs, 16); // struct is 17 bytes + 47 padding

        let a = decode_adc(&ramp());
        assert_eq!(a.r_axis_max[0], 0x0706);
        assert_eq!(a.r_axis_smoothing[0], 12);
        assert_eq!(a.r_axis_invert, [21, 22, 23]); // 24 bytes + 40 padding

        let g = decode_gpio(&ramp());
        assert_eq!(g.pin_mode[0], 1);
        assert_eq!(g.button_mode[0], 11);
        assert_eq!(g.spi_mode, 43);
        assert_eq!(g.spi_clk_pulse_length, 46); // 47 bytes + 17 padding

        let l = decode_license(&ramp());
        assert_eq!(l.firmware_version.patch, 3);
        assert_eq!(l.device_id[0], u32::from_le_bytes([16, 17, 18, 19]));
        assert!(!l.is_registered); // byte 28; 29 bytes + 35 padding
    }

    #[test]
    fn decode_state_report() {
        let mut r = [0u8; REPORT];
        r[0] = REPORT_GENERIC;
        r[5] = 1;
        r[6..8].copy_from_slice(&(-5000i16).to_le_bytes());
        r[8..10].copy_from_slice(&2500i16.to_le_bytes());
        let s = decode_state(&r, 900).unwrap();
        assert!(s.is_registered);
        assert_eq!((s.position, s.torque), (-5000, 2500));
        assert_eq!(s.position_degrees, -225.0);

        r[0] = 1;
        assert!(decode_state(&r, 900).is_none());
        assert!(decode_state(&[REPORT_GENERIC, 0], 900).is_none());
    }

    #[test]
    fn json_names_match_frontend() {
        let j = serde_json::to_value(decode_hardware(&ramp())).unwrap();
        assert!(j.get("encoderCPR").is_some());
        let j = serde_json::to_value(decode_effects(&ramp())).unwrap();
        assert!(j.get("directXConstantDirection").is_some());
        let j = serde_json::to_value(decode_adc(&ramp())).unwrap();
        assert!(j.get("rAxisToButtonLow").is_some());
    }
}
