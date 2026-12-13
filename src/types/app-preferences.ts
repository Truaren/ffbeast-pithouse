import type { Theme } from "@/theme";

export interface SidebarConfigItem {
  id: string;
  visible: boolean;
  order: number;
}

export type UpdateChannel = "stable" | "preview";

export interface AppPreferences {
  theme: Theme;
  /** Data URL, or empty for the built-in image. */
  wheelImageUrl: string;
  wheelName: string;
  baseName: string;
  baseImageUrl: string;
  pedalDeviceId: string;
  pedalName: string;
  pedalImageUrl: string;
  hiddenPedals: string[];
  invertedPedals: string[];
  pedalBindings: {
    Throttle: number;
    Brake: number;
    Clutch: number;
  };
  autoCheckUpdates: boolean;
  /**
   * Where updates come from. Stable: releases only. Preview: also versions
   * that are not released yet (GitHub pre-releases).
   */
  updateChannel?: UpdateChannel;
  autoProfiles: { exeName: string; profileId: string }[];
  sidebarConfig?: SidebarConfigItem[];
  /** License state of the last connected wheel. Set from the device only. */
  isPro: boolean;
  centerWheelKey?: string | null;
  performance: {
    /** Read by the backend when the window is created. */
    disableHardwareAcceleration: boolean;
    safeMode: boolean;
  };
}
