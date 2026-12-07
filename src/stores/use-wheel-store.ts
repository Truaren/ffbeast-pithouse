import { create } from "zustand";

import type { DeviceState } from "@/wheel";

interface WheelState {
  isConnected: boolean;
  deviceState: DeviceState | null;
  deviceId: string | null;
  firmwareVersion: string | null;
}

/** Mirrors the connected wheel. Written by the store coordinator only. */
export const useWheelStore = create<WheelState>()(() => ({
  isConnected: false,
  deviceState: null,
  deviceId: null,
  firmwareVersion: null,
}));
