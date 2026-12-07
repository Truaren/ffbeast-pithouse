import { useEffect, useState } from "react";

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

/** Live state of all game controllers known to the browser engine. */
export function useGamepads(): GamepadState[] {
  const [gamepads, setGamepads] = useState<GamepadState[]>([]);

  useEffect(() => {
    let last: GamepadState[] = [];
    let frame = 0;
    const update = () => {
      const next = read();
      if (gamepadsDiffer(next, last)) {
        last = next;
        setGamepads(next);
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, []);

  return gamepads;
}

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
