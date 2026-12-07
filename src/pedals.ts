/** Pedal types and calibration math, independent of React. */

export type PedalName = "clutch" | "brake" | "throttle";

export interface PedalConfig {
  throtl_min: number;
  throtl_max: number;
  brake_min: number;
  brake_max: number;
  clutch_min: number;
  clutch_max: number;
}

export interface PedalLive {
  raw: Record<PedalName, number>;
  /** Pedal travel, 0 to 1. */
  telemetry: Record<PedalName, number>;
}

export interface PedalPlugin {
  id: string;
  name: string;
  inverted: Record<PedalName, boolean>;
}

export interface PedalStatus {
  connected: boolean;
  active: string;
  plugins: PedalPlugin[];
  config: PedalConfig | null;
  defaults: PedalConfig | null;
}

export interface Range {
  min: number;
  max: number;
}

const KEYS = {
  throttle: ["throtl_min", "throtl_max"],
  brake: ["brake_min", "brake_max"],
  clutch: ["clutch_min", "clutch_max"],
} as const;

export function getRange(config: PedalConfig, pedal: PedalName): Range {
  const [min, max] = KEYS[pedal];
  return { min: config[min], max: config[max] };
}

export function withRange(
  config: PedalConfig,
  pedal: PedalName,
  range: Range,
): PedalConfig {
  const [min, max] = KEYS[pedal];
  return { ...config, [min]: range.min, [max]: range.max };
}

/**
 * Shrinks a calibrated range by dead zones in percent. `min` applies to the
 * released end of the travel, which is the high end on inverted pedals.
 */
export function withDeadzones(
  range: Range,
  deadzone: Range,
  inverted: boolean,
): Range {
  const span = range.max - range.min;
  const low = inverted ? deadzone.max : deadzone.min;
  const high = inverted ? deadzone.min : deadzone.max;
  return {
    min: Math.round(range.min + (span * low) / 100),
    max: Math.round(range.max - (span * high) / 100),
  };
}
