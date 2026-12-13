/** The steps of the pedal setup, independent of React and the backend. */
import type { PedalName, ScanDevice } from "@/pedals";

import {
  advance,
  type Assigned,
  canFinish,
  type Capture,
  finish,
  normalize,
  startCapture,
} from "./capture";

/** The throttle first, because everyone has one. */
const ORDER: PedalName[] = ["throttle", "brake", "clutch"];
/** An axis that moved this far belongs to the device the user means. */
const FOUND_MOVE = 0.2;

export interface WizardState {
  devices: ScanDevice[];
  /** Where the axes were when the device showed up. */
  first: Record<string, number[]>;
  /** The device that moved or was clicked, until it is ready. */
  wanted: string | null;
  deviceId: string | null;
  /** The pedal that is being set up, or null if all are decided. */
  capture: Capture | null;
  /** Earlier calibration of this device. */
  kept: Assigned;
  assigned: Assigned;
  skipped: PedalName[];
  /** Pedals that were calibrated now. */
  changed: PedalName[];
}

export const initialWizard: WizardState = {
  devices: [],
  first: {},
  wanted: null,
  deviceId: null,
  capture: null,
  kept: {},
  assigned: {},
  skipped: [],
  changed: [],
};

export type WizardAction =
  | { type: "scan"; devices: ScanDevice[]; now: number }
  | { type: "want"; id: string | null }
  /** The device is ready. `only` sets up one pedal and keeps the others. */
  | { type: "begin"; id: string; kept: Assigned; only?: PedalName; now: number }
  | { type: "redo"; pedal: PedalName; now: number }
  | { type: "startOver"; now: number }
  | { type: "skip"; now: number }
  | { type: "done"; now: number };

export const currentDevice = (s: WizardState) =>
  s.devices.find((d) => d.id === s.deviceId);

/** Pedals that known devices do not have cannot be set up. */
const isAvailable = (device: ScanDevice | undefined, pedal: PedalName) =>
  !device?.plugin || device.assigned[pedal] !== undefined;

function goOn(s: WizardState, now: number): WizardState {
  const device = currentDevice(s);
  const next = ORDER.find(
    (p) => !s.assigned[p] && !s.skipped.includes(p) && isAvailable(device, p),
  );
  return { ...s, capture: next ? startCapture(next, now) : null };
}

function scan(
  state: WizardState,
  devices: ScanDevice[],
  now: number,
): WizardState {
  const s = { ...state, devices };
  if (s.deviceId) {
    const device = currentDevice(s);
    // Unplugged: begin again when something moves.
    if (!device) return { ...initialWizard, devices };
    const values = normalize(device.axes);
    if (!s.capture || !values) return s;
    const fixed = device.plugin ? device.assigned[s.capture.pedal] : undefined;
    return {
      ...s,
      capture: advance(s.capture, values, now, s.assigned, fixed),
    };
  }

  const first = { ...s.first };
  let wanted = s.wanted;
  for (const d of devices) {
    const values = normalize(d.axes);
    if (!values) continue;
    const start = (first[d.id] ??= values);
    wanted ??= values.some((v, i) => Math.abs(v - start[i]) > FOUND_MOVE)
      ? d.id
      : null;
  }
  return { ...s, first, wanted };
}

export function wizardReducer(
  s: WizardState,
  action: WizardAction,
): WizardState {
  switch (action.type) {
    case "scan":
      return scan(s, action.devices, action.now);
    case "want":
      // What moved before must not choose a device again.
      return { ...s, wanted: action.id, first: {} };
    case "begin": {
      const begun: WizardState = {
        ...initialWizard,
        devices: s.devices,
        deviceId: action.id,
        kept: action.kept,
      };
      if (!action.only) return goOn(begun, action.now);
      const assigned = { ...action.kept };
      delete assigned[action.only];
      return {
        ...begun,
        assigned,
        skipped: ORDER.filter((p) => p !== action.only && !assigned[p]),
        capture: startCapture(action.only, action.now),
      };
    }
    case "redo": {
      const { pedal, now } = action;
      const assigned = { ...s.assigned };
      const before = assigned[pedal];
      delete assigned[pedal];
      return {
        ...s,
        assigned,
        // Skipping now goes back to what it was a moment ago.
        kept: before ? { ...s.kept, [pedal]: before } : s.kept,
        skipped: s.skipped.filter((p) => p !== pedal),
        capture: startCapture(pedal, now),
      };
    }
    case "startOver":
      return s.capture
        ? { ...s, capture: startCapture(s.capture.pedal, action.now) }
        : s;
    case "skip": {
      if (!s.capture) return s;
      const { pedal } = s.capture;
      const before = s.kept[pedal];
      return goOn(
        {
          ...s,
          assigned: before ? { ...s.assigned, [pedal]: before } : s.assigned,
          skipped: [...s.skipped, pedal],
        },
        action.now,
      );
    }
    case "done": {
      if (!s.capture || !canFinish(s.capture)) return s;
      const { pedal } = s.capture;
      return goOn(
        {
          ...s,
          assigned: { ...s.assigned, [pedal]: finish(s.capture) },
          changed: [...s.changed.filter((p) => p !== pedal), pedal],
        },
        action.now,
      );
    }
  }
}
