import { create } from "zustand";

import type { PedalName } from "@/pedals";

const RELEASED: Record<PedalName, number> = {
  clutch: 0,
  brake: 0,
  throttle: 0,
};

/**
 * Travel of the pedals, 0 to 1. Separate from the page, so that 60 updates per
 * second render only what shows them.
 */
export const usePedalLive = create<Record<PedalName, number>>()(() => RELEASED);

export const resetPedalTravel = () => usePedalLive.setState(RELEASED);

export const usePedalTravel = (pedal: PedalName) =>
  usePedalLive((s) => s[pedal]);
