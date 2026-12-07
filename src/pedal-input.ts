/** Pedals as game controllers, the way they are bound on the Dashboard. */
import type { AppPreferences } from "@/types";

export const PEDALS = ["Throttle", "Brake", "Clutch"] as const;
export type Pedal = (typeof PEDALS)[number];

interface Pad {
  id: string;
  axes: readonly number[];
}

export const findPedalPad = <P extends Pad>(
  pads: readonly P[],
  deviceId: string,
): P | undefined =>
  pads.find((p) =>
    deviceId ? p.id === deviceId : p.id.toLowerCase().includes("feel vr"),
  );

/** How far a pedal is pressed, in percent. */
export function pedalTravel(
  pad: Pad | undefined,
  pedal: Pedal,
  {
    pedalBindings,
    invertedPedals,
  }: Pick<AppPreferences, "pedalBindings" | "invertedPedals">,
): number {
  const raw = pad?.axes[pedalBindings[pedal]];
  if (raw === undefined) return 0;
  const percent = Math.max(0, Math.min(100, (raw + 1) * 50));
  return invertedPedals.includes(pedal) ? 100 - percent : percent;
}
