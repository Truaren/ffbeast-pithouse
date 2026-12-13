/**
 * Finds out which axis a pedal moves and how far. The user presses as often as
 * they like and decides when it is enough.
 *
 * All values are parts of the range the device declares, 0 to 1.
 */
import type { PedalName, ScanAxis } from "@/pedals";

/** What belongs to a pedal. Pressing moves it from `rest` to `end`. */
export interface PedalAxis {
  axis: number;
  rest: number;
  end: number;
}

export type Assigned = Partial<Record<PedalName, PedalAxis>>;

export interface Capture {
  pedal: PedalName;
  /**
   * `rest`: waits until nothing moves. `press`: waits for an axis to move.
   * `travel`: collects until the user is done.
   */
  phase: "rest" | "press" | "travel";
  /** Since when nothing has moved. */
  stillSince: number;
  last: number[];
  base: number[];
  axis: number;
  direction: 1 | -1;
  lowest: number;
  highest: number;
  /** Longest way from the resting place so far. */
  travel: number;
  presses: number;
  isDown: boolean;
  /** Closest to the resting place since the last release. */
  closest: number;
  /** The pedal did not come back further than this after a press. */
  hysteresis: number;
}

const STILL_MS = 500;
const NOISE = 0.012;
const MIN_MOVE = 0.08;
export const MIN_TRAVEL = 0.1;
/** Room for noise, so a pedal is really 0% when released and 100% when down. */
const REST_MARGIN = 0.006;
const END_MARGIN = 0.004;

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

export const isInverted = (a: PedalAxis) => a.end < a.rest;

export const startCapture = (pedal: PedalName, now: number): Capture => ({
  pedal,
  phase: "rest",
  stillSince: now,
  last: [],
  base: [],
  axis: -1,
  direction: 1,
  lowest: 0,
  highest: 0,
  travel: 0,
  presses: 0,
  isDown: false,
  closest: 1,
  hysteresis: 0,
});

/**
 * Takes new values into account.
 *
 * @param assigned axes of the other pedals. Two pedals can share an axis if
 *   they pull it into different directions, so only that side is taken.
 * @param fixedAxis the axis of the pedal, if it is known already
 */
export function advance(
  c: Capture,
  values: number[],
  now: number,
  assigned: Assigned,
  fixedAxis?: number,
): Capture {
  if (c.phase === "rest") {
    const moved = values.some((v, i) => !(Math.abs(v - c.last[i]) <= NOISE));
    if (moved) return { ...c, last: values, stillSince: now };
    return now - c.stillSince < STILL_MS
      ? c
      : { ...c, phase: "press", base: values };
  }

  if (c.phase === "press") {
    const isTaken = (axis: number, direction: number) =>
      Object.entries(assigned).some(
        ([pedal, a]) =>
          pedal !== c.pedal &&
          a.axis === axis &&
          (isInverted(a) ? -1 : 1) === direction,
      );
    let axis = -1;
    let most = MIN_MOVE;
    values.forEach((v, i) => {
      const way = v - c.base[i];
      if (fixedAxis !== undefined && i !== fixedAxis) return;
      if (fixedAxis === undefined && isTaken(i, Math.sign(way))) return;
      if (Math.abs(way) > most) {
        most = Math.abs(way);
        axis = i;
      }
    });
    if (axis < 0) return c;
    return {
      ...c,
      phase: "travel",
      axis,
      direction: values[axis] > c.base[axis] ? 1 : -1,
      lowest: c.base[axis],
      highest: c.base[axis],
    };
  }

  const value = values[c.axis];
  const way = (value - c.base[c.axis]) * c.direction;
  const next = { ...c };
  // The other side of the axis may belong to another pedal.
  if (way > -NOISE) {
    next.lowest = Math.min(c.lowest, value);
    next.highest = Math.max(c.highest, value);
    next.travel = Math.max(c.travel, way);
  }
  if (!c.isDown && way > next.travel * 0.6 && way > MIN_MOVE) {
    next.isDown = true;
    if (c.presses > 0) next.hysteresis = Math.max(c.hysteresis, c.closest);
  } else if (c.isDown && way < next.travel * 0.2) {
    next.isDown = false;
    next.presses = c.presses + 1;
    next.closest = 1;
  }
  if (!next.isDown) next.closest = Math.min(next.closest, Math.max(0, way));
  return next;
}

export const canFinish = (c: Capture) =>
  c.phase === "travel" && c.travel > MIN_TRAVEL;

export function finish(c: Capture): PedalAxis {
  const back = Math.max(c.hysteresis, c.presses > 0 ? c.closest : 0);
  const rest = clamp(back, 0, c.travel * 0.2) + REST_MARGIN;
  return {
    axis: c.axis,
    rest: c.base[c.axis] + c.direction * rest,
    end: c.base[c.axis] + c.direction * (c.travel - END_MARGIN),
  };
}

/** How far a pedal is pressed, 0 to 1. */
export const travelOf = (a: PedalAxis, values: number[]) =>
  clamp((values[a.axis] - a.rest) / (a.end - a.rest));

/** How far the pedal looks pressed while it is being set up. */
export const captureTravel = (c: Capture, values: number[]) =>
  c.phase === "travel"
    ? clamp(
        ((values[c.axis] - c.base[c.axis]) * c.direction) /
          Math.max(c.travel, 0.3),
      )
    : 0;

/** The two pedals on one axis, if there are any. */
export function sharedAxis(assigned: Assigned): [PedalName, PedalName] | null {
  const all = Object.entries(assigned) as [PedalName, PedalAxis][];
  for (const [i, [a, x]] of all.entries())
    for (const [b, y] of all.slice(i + 1)) if (x.axis === y.axis) return [a, b];
  return null;
}

// ─── Raw values of the device ─────────────────────────

/** Null until the device has reported all of its axes. */
export function normalize(axes: ScanAxis[]): number[] | null {
  const values = axes.map((a) =>
    a.value === null ? null : (a.value - a.min) / (a.max - a.min),
  );
  return values.every((v) => v !== null) ? values : null;
}

export const toRaw = (part: number, { min, max }: ScanAxis) =>
  Math.round(min + clamp(part) * (max - min));

export const fromRaw = (raw: number, { min, max }: ScanAxis) =>
  (raw - min) / (max - min);

/** Min and max as the backend wants them, always in this order. */
export function rawRange(a: PedalAxis, axes: ScanAxis[]) {
  const ends = [toRaw(a.rest, axes[a.axis]), toRaw(a.end, axes[a.axis])];
  return { min: Math.min(...ends), max: Math.max(...ends) };
}
