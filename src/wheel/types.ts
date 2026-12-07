/** Settings and state of the wheel, as sent by the Rust backend. */

export interface EffectSettings {
  motionRange: number;
  staticDampeningStrength: number;
  softStopDampeningStrength: number;
  totalEffectStrength: number;
  integratedSpringStrength: number;
  softStopRange: number;
  softStopStrength: number;
  directXConstantDirection: number;
  directXSpringStrength: number;
  directXConstantStrength: number;
  directXPeriodicStrength: number;
  dynamicDampeningStrength: number;
}

export interface HardwareSettings {
  encoderCPR: number;
  integralGain: number;
  proportionalGain: number;
  forceEnabled: number;
  debugTorque: number;
  amplifierGain: number;
  calibrationMagnitude: number;
  calibrationSpeed: number;
  powerLimit: number;
  brakingLimit: number;
  positionSmoothing: number;
  speedBufferSize: number;
  encoderDirection: number;
  forceDirection: number;
  polePairs: number;
}

export interface AdcSettings {
  rAxisMin: number[];
  rAxisMax: number[];
  rAxisSmoothing: number[];
  rAxisToButtonLow: number[];
  rAxisToButtonHigh: number[];
  rAxisInvert: number[];
}

export interface GpioSettings {
  extensionMode: number;
  pinMode: number[];
  buttonMode: number[];
  spiMode: number;
  spiLatchMode: number;
  spiLatchDelay: number;
  spiClkPulseLength: number;
}

export interface DeviceSettings {
  effects: EffectSettings;
  hardware: HardwareSettings;
  adc: AdcSettings;
  gpio: GpioSettings;
}

export interface DeviceState {
  isRegistered: boolean;
  /** Raw position, -10000 to 10000. */
  position: number;
  /** Raw torque, -10000 to 10000. */
  torque: number;
  positionDegrees: number;
}

export interface WheelSnapshot {
  license: {
    firmwareVersion: {
      releaseType: number;
      major: number;
      minor: number;
      patch: number;
    };
    deviceId: number[];
    isRegistered: boolean;
  };
  settings: DeviceSettings;
}

export interface SettingWrite {
  field: number;
  index: number;
  value: number;
}
