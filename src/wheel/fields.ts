import type { DeviceSettings, SettingWrite } from "./types";

/** `SettingsFieldEnum` of the firmware. */
export enum SettingField {
  DirectXConstantDirection = 0,
  DirectXSpringStrength = 1,
  DirectXConstantStrength = 2,
  DirectXPeriodicStrength = 3,
  TotalEffectStrength = 4,
  MotionRange = 5,
  SoftStopStrength = 6,
  SoftStopRange = 7,
  StaticDampeningStrength = 8,
  SoftStopDampeningStrength = 9,
  DynamicDampeningStrength = 10,
  ForceEnabled = 11,
  DebugTorque = 12,
  AmplifierGain = 13,
  CalibrationMagnitude = 15,
  CalibrationSpeed = 16,
  PowerLimit = 17,
  BrakingLimit = 18,
  PositionSmoothing = 19,
  SpeedBufferSize = 20,
  EncoderDirection = 21,
  ForceDirection = 22,
  PolePairs = 23,
  EncoderCPR = 24,
  PGain = 25,
  IGain = 26,
  ExtensionMode = 27,
  PinMode = 28,
  ButtonMode = 29,
  SpiMode = 30,
  SpiLatchMode = 31,
  SpiLatchDelay = 32,
  SpiClkPulseLength = 33,
  AdcMinDeadZone = 34,
  AdcMaxDeadZone = 35,
  AdcToButtonLow = 36,
  AdcToButtonHigh = 37,
  AdcSmoothing = 38,
  AdcInvert = 39,
  IntegratedSpringStrength = 43,
}

type Location = {
  [S in keyof DeviceSettings]: { scope: S; key: keyof DeviceSettings[S] };
}[keyof DeviceSettings];

const effects = (key: keyof DeviceSettings["effects"]): Location => ({
  scope: "effects",
  key,
});
const hardware = (key: keyof DeviceSettings["hardware"]): Location => ({
  scope: "hardware",
  key,
});
const adc = (key: keyof DeviceSettings["adc"]): Location => ({
  scope: "adc",
  key,
});
const gpio = (key: keyof DeviceSettings["gpio"]): Location => ({
  scope: "gpio",
  key,
});

/** Where each field lives in {@link DeviceSettings}. */
export const FIELD_LOCATION: Record<SettingField, Location> = {
  [SettingField.DirectXConstantDirection]: effects("directXConstantDirection"),
  [SettingField.DirectXSpringStrength]: effects("directXSpringStrength"),
  [SettingField.DirectXConstantStrength]: effects("directXConstantStrength"),
  [SettingField.DirectXPeriodicStrength]: effects("directXPeriodicStrength"),
  [SettingField.TotalEffectStrength]: effects("totalEffectStrength"),
  [SettingField.MotionRange]: effects("motionRange"),
  [SettingField.SoftStopStrength]: effects("softStopStrength"),
  [SettingField.SoftStopRange]: effects("softStopRange"),
  [SettingField.StaticDampeningStrength]: effects("staticDampeningStrength"),
  [SettingField.SoftStopDampeningStrength]: effects(
    "softStopDampeningStrength",
  ),
  [SettingField.DynamicDampeningStrength]: effects("dynamicDampeningStrength"),
  [SettingField.IntegratedSpringStrength]: effects("integratedSpringStrength"),
  [SettingField.ForceEnabled]: hardware("forceEnabled"),
  [SettingField.DebugTorque]: hardware("debugTorque"),
  [SettingField.AmplifierGain]: hardware("amplifierGain"),
  [SettingField.CalibrationMagnitude]: hardware("calibrationMagnitude"),
  [SettingField.CalibrationSpeed]: hardware("calibrationSpeed"),
  [SettingField.PowerLimit]: hardware("powerLimit"),
  [SettingField.BrakingLimit]: hardware("brakingLimit"),
  [SettingField.PositionSmoothing]: hardware("positionSmoothing"),
  [SettingField.SpeedBufferSize]: hardware("speedBufferSize"),
  [SettingField.EncoderDirection]: hardware("encoderDirection"),
  [SettingField.ForceDirection]: hardware("forceDirection"),
  [SettingField.PolePairs]: hardware("polePairs"),
  [SettingField.EncoderCPR]: hardware("encoderCPR"),
  [SettingField.PGain]: hardware("proportionalGain"),
  [SettingField.IGain]: hardware("integralGain"),
  [SettingField.ExtensionMode]: gpio("extensionMode"),
  [SettingField.PinMode]: gpio("pinMode"),
  [SettingField.ButtonMode]: gpio("buttonMode"),
  [SettingField.SpiMode]: gpio("spiMode"),
  [SettingField.SpiLatchMode]: gpio("spiLatchMode"),
  [SettingField.SpiLatchDelay]: gpio("spiLatchDelay"),
  [SettingField.SpiClkPulseLength]: gpio("spiClkPulseLength"),
  [SettingField.AdcMinDeadZone]: adc("rAxisMin"),
  [SettingField.AdcMaxDeadZone]: adc("rAxisMax"),
  [SettingField.AdcToButtonLow]: adc("rAxisToButtonLow"),
  [SettingField.AdcToButtonHigh]: adc("rAxisToButtonHigh"),
  [SettingField.AdcSmoothing]: adc("rAxisSmoothing"),
  [SettingField.AdcInvert]: adc("rAxisInvert"),
};

/**
 * The fields a profile changes on the wheel, with their valid range.
 *
 * Everything else describes the rig itself: motor, encoder, directions,
 * calibration, wiring. A profile must never change those, because a wrong pole
 * pair count or force direction makes the wheel run away on its own.
 */
const PROFILE_FIELDS: [SettingField, min: number, max: number][] = [
  [SettingField.MotionRange, 1, 65535],
  [SettingField.TotalEffectStrength, 0, 100],
  [SettingField.IntegratedSpringStrength, 0, 100],
  [SettingField.StaticDampeningStrength, 0, 100],
  [SettingField.DynamicDampeningStrength, 0, 100],
  [SettingField.SoftStopRange, 0, 255],
  [SettingField.SoftStopStrength, 0, 100],
  [SettingField.SoftStopDampeningStrength, 0, 100],
  [SettingField.DirectXConstantDirection, -1, 1],
  [SettingField.DirectXSpringStrength, 0, 100],
  [SettingField.DirectXConstantStrength, 0, 100],
  [SettingField.DirectXPeriodicStrength, 0, 100],
  [SettingField.PowerLimit, 0, 100],
  [SettingField.PositionSmoothing, 0, 100],
  [SettingField.SpeedBufferSize, 0, 255],
];

/** Settings from a file or another version may lack parts. */
export type StoredSettings = {
  [S in keyof DeviceSettings]?: Partial<DeviceSettings[S]>;
};

export function getSetting(
  settings: StoredSettings,
  field: SettingField,
): number | number[] | undefined {
  const { scope, key } = FIELD_LOCATION[field];
  const section = settings[scope] as
    | Record<string, number | number[] | undefined>
    | undefined;
  return section?.[key];
}

export function withSetting(
  settings: DeviceSettings,
  field: SettingField,
  value: number,
  index = 0,
): DeviceSettings {
  const { scope, key } = FIELD_LOCATION[field];
  const current = getSetting(settings, field);
  return {
    ...settings,
    [scope]: {
      ...settings[scope],
      [key]: Array.isArray(current)
        ? current.map((v, i) => (i === index ? value : v))
        : value,
    },
  };
}

/**
 * What applying a profile writes to the wheel. Missing and invalid values are
 * skipped, so the wheel keeps its own. (Up to 4.2.0 the motion range slider
 * stored its value as "position smoothing", so such profiles exist.)
 */
export function profileWrites(profile: StoredSettings): SettingWrite[] {
  return PROFILE_FIELDS.flatMap(([field, min, max]) => {
    const value = getSetting(profile, field);
    const valid =
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= min &&
      value <= max &&
      !(field === SettingField.DirectXConstantDirection && value === 0);
    return valid ? [{ field, index: 0, value }] : [];
  });
}

export function applyWrites(
  settings: DeviceSettings,
  writes: SettingWrite[],
): DeviceSettings {
  return writes.reduce(
    (s, w) => withSetting(s, w.field as SettingField, w.value, w.index),
    settings,
  );
}

/** Whether the wheel already runs with the settings of a profile. */
export function matchesProfile(
  settings: DeviceSettings,
  profile: StoredSettings,
): boolean {
  const writes = profileWrites(profile);
  return (
    writes.length > 0 &&
    writes.every(
      (w) => getSetting(settings, w.field as SettingField) === w.value,
    )
  );
}

/**
 * What a preset made on someone else's rig changes here. The power limit
 * depends on the motor and power supply, so it stays as it is.
 */
export const presetWrites = (
  preset: StoredSettings,
  isPro: boolean,
): SettingWrite[] =>
  profileWrites(preset).filter(
    ({ field }) =>
      (field as SettingField) !== SettingField.PowerLimit &&
      (isPro || !PRO_FIELDS.includes(field as SettingField)),
  );

/**
 * Settings for a profile made from a preset. Without a wheel (`current` is
 * null) they contain only what the preset changes, so applying the profile
 * later keeps everything else.
 */
export const adoptPreset = (
  current: DeviceSettings | null,
  preset: StoredSettings,
  isPro: boolean,
): DeviceSettings =>
  applyWrites(
    current ?? ({ effects: {}, hardware: {} } as DeviceSettings),
    presetWrites(preset, isPro),
  );

/** Fields that only a registered (PRO) wheel accepts. */
export const PRO_FIELDS: readonly SettingField[] = [
  SettingField.PositionSmoothing,
  SettingField.SpeedBufferSize,
  SettingField.IntegratedSpringStrength,
  SettingField.DynamicDampeningStrength,
  SettingField.SoftStopRange,
  SettingField.SoftStopStrength,
  SettingField.SoftStopDampeningStrength,
  SettingField.DirectXSpringStrength,
  SettingField.DirectXConstantStrength,
  SettingField.DirectXPeriodicStrength,
];
