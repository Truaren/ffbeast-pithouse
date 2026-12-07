import { create } from "zustand";

import { DEFAULT_DEVICE_SETTINGS } from "@/config";
import { type DeviceSettings, type SettingField, withSetting } from "@/wheel";

interface DeviceSettingsStore {
  settings: DeviceSettings;
  setSettings: (settings: DeviceSettings) => void;
  updateSetting: (field: SettingField, value: number, index?: number) => void;
}

/** Settings shown in the UI. While a wheel is connected, they are its own. */
export const useDeviceSettingsStore = create<DeviceSettingsStore>()((set) => ({
  settings: DEFAULT_DEVICE_SETTINGS,
  setSettings: (settings) => set({ settings }),
  updateSetting: (field, value, index) =>
    set((s) => ({ settings: withSetting(s.settings, field, value, index) })),
}));
