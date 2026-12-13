import { useSyncExternalStore } from "react";

export interface GamepadState {
  index: number;
  id: string;
  axes: readonly number[];
  buttons: readonly boolean[];
}

const AXIS_THRESHOLD = 0.002;

const read = (): GamepadState[] =>
  navigator
    .getGamepads()
    .filter((gp) => gp !== null)
    .map((gp) => ({
      index: gp.index,
      id: gp.id,
      axes: [...gp.axes],
      buttons: gp.buttons.map((b) => b.pressed),
    }));

export function gamepadsDiffer(a: GamepadState[], b: GamepadState[]): boolean {
  return (
    a.length !== b.length ||
    a.some((gp, i) => {
      const other = b[i];
      return (
        gp.id !== other.id ||
        gp.index !== other.index ||
        gp.axes.length !== other.axes.length ||
        gp.axes.some((v, j) => Math.abs(v - other.axes[j]) > AXIS_THRESHOLD) ||
        gp.buttons.some((v, j) => v !== other.buttons[j])
      );
    })
  );
}

/** One polling loop for all components, running only while it is needed. */
const listeners = new Set<() => void>();
let latest: GamepadState[] = [];
let frame = 0;

const poll = () => {
  const next = read();
  if (gamepadsDiffer(next, latest)) {
    latest = next;
    listeners.forEach((listener) => listener());
  }
  // Without a controller there is nothing to ask for until one connects.
  frame =
    listeners.size > 0 && next.length > 0 ? requestAnimationFrame(poll) : 0;
};

const startPolling = () => {
  if (!frame && listeners.size > 0) frame = requestAnimationFrame(poll);
};

if (typeof window !== "undefined")
  window.addEventListener("gamepadconnected", startPolling);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Polls at least once: controllers may be known already.
  startPolling();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
};

/** Live state of all game controllers known to the browser engine. */
export const useGamepads = (): GamepadState[] =>
  useSyncExternalStore(subscribe, () => latest);

/** The joystick interface of the FFBeast wheel (045b:59d7). */
export const findWheelPad = (pads: GamepadState[]) =>
  pads.find((p) => /045b/i.test(p.id) && /59d7/i.test(p.id));

/** How far an axis must move to be taken as the pressed pedal. */
const BIND_THRESHOLD = 0.15;

/** The first axis that moved away from its position in `baseline`. */
export function findMovedAxis(baseline: GamepadState[], now: GamepadState[]) {
  for (const pad of now) {
    const before = baseline.find((p) => p.index === pad.index);
    const axis = pad.axes.findIndex(
      (v, i) => Math.abs(v - (before?.axes[i] ?? v)) > BIND_THRESHOLD,
    );
    if (axis >= 0) return { id: pad.id, axis };
  }
  return null;
}
