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
  /** Empty if it is for any game, undefined in profiles of older versions. */
  game?: string;
  /** The community preset it was installed from. */
  presetId?: string;
  deviceSettings: DeviceSettings;
  appPreferences: ProfilePreferences;
}
