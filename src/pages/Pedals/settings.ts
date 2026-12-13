/** What the page remembers for each pedal model. */
import type { PedalConfig, PedalName, Range } from "@/pedals";

import { type Point, PRESETS } from "./curve";

export const PEDALS: PedalName[] = ["clutch", "brake", "throttle"];

export const DEFAULT_LABELS: Record<PedalName, string> = {
  clutch: "Clutch",
  brake: "Brake",
  throttle: "Throttle",
};

export interface PedalSettings {
  curves: Record<PedalName, Point[]>;
  reversed: Record<PedalName, boolean>;
  deadzones: Record<PedalName, Range>;
  /** Calibrated range without dead zones. */
  calibrated: PedalConfig | null;
  labels: Record<PedalName, string>;
  hidden: Record<PedalName, boolean>;
}

const forEachPedal = <T>(value: T): Record<PedalName, T> => ({
  clutch: value,
  brake: value,
  throttle: value,
});

export const defaultSettings = (): PedalSettings => ({
  curves: forEachPedal(PRESETS.Linear),
  reversed: forEachPedal(false),
  deadzones: forEachPedal({ min: 0, max: 0 }),
  calibrated: null,
  labels: DEFAULT_LABELS,
  hidden: forEachPedal(false),
});

/** Raw values differ between pedal models, so each has its own settings. */
const storageKey = (plugin: string) => `pithouse_pedals_v3:${plugin}`;

/** Stored curves have their Y axis pointing down, like the old chart. */
const flip = (curves: PedalSettings["curves"]): PedalSettings["curves"] => {
  const flipped = { ...curves };
  for (const pedal of PEDALS)
    flipped[pedal] = curves[pedal].map(([x, y]) => [x, 1 - y]);
  return flipped;
};

export function parseSettings(stored: string | null): PedalSettings {
  const settings = defaultSettings();
  if (!stored) return settings;
  try {
    const saved = JSON.parse(stored) as Partial<PedalSettings>;
    return {
      ...settings,
      ...saved,
      curves: saved.curves ? flip(saved.curves) : settings.curves,
    };
  } catch {
    return settings;
  }
}

export const serializeSettings = (settings: PedalSettings) =>
  JSON.stringify({ ...settings, curves: flip(settings.curves) });

export const loadSettings = (plugin: string) =>
  parseSettings(localStorage.getItem(storageKey(plugin)));

export const saveSettings = (plugin: string, settings: PedalSettings) =>
  localStorage.setItem(storageKey(plugin), serializeSettings(settings));
