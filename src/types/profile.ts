import type { DeviceSettings } from "@/wheel";

import type { AppPreferences } from "./app-preferences";

/** The part of the app preferences that belongs to a profile. */
export type ProfilePreferences = Partial<
  Pick<
    AppPreferences,
    "pedalBindings" | "hiddenPedals" | "invertedPedals" | "isPro" | "wheelName"
  >
>;

export interface Profile {
  id: string;
  name: string;
  isDefault?: boolean;
  deviceSettings: DeviceSettings;
  appPreferences: ProfilePreferences;
}
