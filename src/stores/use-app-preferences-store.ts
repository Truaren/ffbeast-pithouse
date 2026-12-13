import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";

import {
  AUTO_IMAGE_CROP_ALPHA_THRESHOLD,
  DEFAULT_APP_PREFERENCES,
} from "@/config";
import { native } from "@/native";
import { type Theme } from "@/theme";
import type { AppPreferences, UpdateChannel } from "@/types";
import { cropTransparentAny } from "@/utils/crop";

import { diskWriter } from "./persist";

interface AppPreferencesState {
  preferences: AppPreferences;
}

interface AppPreferencesActions {
  setTheme: (theme: Theme) => void;
  setWheelImage: (file: File) => Promise<void>;
  resetWheelImage: () => void;
  setWheelName: (name: string) => void;
  setBaseName: (name: string) => void;
  setBaseImage: (file: File) => Promise<void>;
  setPedalDeviceId: (id: string) => void;
  setPedalName: (name: string) => void;
  setPedalImage: (file: File) => Promise<void>;
  togglePedalVisibility: (pedal: "Throttle" | "Brake" | "Clutch") => void;
  togglePedalInversion: (pedal: "Throttle" | "Brake" | "Clutch") => void;
  setPedalBinding: (
    pedal: "Throttle" | "Brake" | "Clutch",
    axisIndex: number,
  ) => void;
  setAutoCheckUpdates: (val: boolean) => void;
  setUpdateChannel: (channel: UpdateChannel) => void;
  setIsPro: (val: boolean) => void;
  addAutoProfile: (exeName: string, profileId: string) => void;
  removeAutoProfile: (exeName: string) => void;
  setSidebarConfig: (
    config: { id: string; visible: boolean; order: number }[],
  ) => void;
  setCenterWheelKey: (key: string | null) => void;
  setPerformanceSetting: (
    key: keyof AppPreferences["performance"],
    value: boolean,
  ) => void;
  replacePreferences: (preferences: AppPreferences) => void;
}

type AppPreferencesStore = AppPreferencesState & AppPreferencesActions;

export const useAppPreferencesStore = create<AppPreferencesStore>()(
  subscribeWithSelector((set) => ({
    preferences: DEFAULT_APP_PREFERENCES,

    setTheme: (theme) => {
      applyThemeToDOM(theme);
      set((state) => ({
        preferences: { ...state.preferences, theme },
      }));
    },

    setWheelImage: async (file) => {
      if (!file.type.startsWith("image/"))
        throw new Error("Provided file is not an image.");

      const canvas = await cropTransparentAny(
        file,
        AUTO_IMAGE_CROP_ALPHA_THRESHOLD,
      );
      if (!canvas) throw new Error("Failed to process the image.");

      set((state) => ({
        preferences: {
          ...state.preferences,
          wheelImageUrl: canvas.toDataURL("image/png"),
        },
      }));
    },

    resetWheelImage: () => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          wheelImageUrl: DEFAULT_APP_PREFERENCES.wheelImageUrl,
        },
      }));
    },

    setWheelName: (name) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          wheelName: name,
        },
      }));
    },

    setBaseName: (name) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          baseName: name,
        },
      }));
    },

    setBaseImage: async (file) => {
      if (!file.type.startsWith("image/"))
        throw new Error("Provided file is not an image.");

      const canvas = await cropTransparentAny(
        file,
        AUTO_IMAGE_CROP_ALPHA_THRESHOLD,
      );
      if (!canvas) throw new Error("Failed to process the image.");

      set((state) => ({
        preferences: {
          ...state.preferences,
          baseImageUrl: canvas.toDataURL("image/png"),
        },
      }));
    },

    setPedalDeviceId: (id) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          pedalDeviceId: id,
        },
      }));
    },

    setPedalName: (name) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          pedalName: name,
        },
      }));
    },

    setPedalImage: async (file) => {
      if (!file.type.startsWith("image/"))
        throw new Error("Provided file is not an image.");

      const canvas = await cropTransparentAny(
        file,
        AUTO_IMAGE_CROP_ALPHA_THRESHOLD,
      );
      if (!canvas) throw new Error("Failed to process the image.");

      set((state) => ({
        preferences: {
          ...state.preferences,
          pedalImageUrl: canvas.toDataURL("image/png"),
        },
      }));
    },

    togglePedalVisibility: (pedal) => {
      set((state) => {
        const hidden = state.preferences.hiddenPedals ?? [];
        const newHidden = hidden.includes(pedal)
          ? hidden.filter((p) => p !== pedal)
          : [...hidden, pedal];
        return {
          preferences: {
            ...state.preferences,
            hiddenPedals: newHidden,
          },
        };
      });
    },

    togglePedalInversion: (pedal) => {
      set((state) => {
        const inverted = state.preferences.invertedPedals ?? [];
        const newInverted = inverted.includes(pedal)
          ? inverted.filter((p) => p !== pedal)
          : [...inverted, pedal];
        return {
          preferences: {
            ...state.preferences,
            invertedPedals: newInverted,
          },
        };
      });
    },

    setPedalBinding: (pedal, axisIndex) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          pedalBindings: {
            ...(state.preferences.pedalBindings ?? {}),
            [pedal]: axisIndex,
          },
        },
      }));
    },

    setAutoCheckUpdates: (val) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          autoCheckUpdates: val,
        },
      }));
    },
    setUpdateChannel: (channel) => {
      set((state) => ({
        preferences: { ...state.preferences, updateChannel: channel },
      }));
    },

    setIsPro: (val) => {
      set((state) =>
        state.preferences.isPro === val
          ? state
          : { preferences: { ...state.preferences, isPro: val } },
      );
    },

    addAutoProfile: (exeName, profileId) => {
      set((state) => {
        const profiles = state.preferences.autoProfiles ?? [];
        // Remove existing mapping for this exe if it exists, then add the new one
        const filtered = profiles.filter(
          (p) => p.exeName.toLowerCase() !== exeName.toLowerCase(),
        );
        return {
          preferences: {
            ...state.preferences,
            autoProfiles: [...filtered, { exeName, profileId }],
          },
        };
      });
    },

    removeAutoProfile: (exeName) => {
      set((state) => {
        const profiles = state.preferences.autoProfiles ?? [];
        return {
          preferences: {
            ...state.preferences,
            autoProfiles: profiles.filter(
              (p) => p.exeName.toLowerCase() !== exeName.toLowerCase(),
            ),
          },
        };
      });
    },

    setSidebarConfig: (config) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          sidebarConfig: config,
        },
      }));
    },

    setCenterWheelKey: (key) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          centerWheelKey: key,
        },
      }));
    },

    setPerformanceSetting: (key, value) => {
      set((state) => ({
        preferences: {
          ...state.preferences,
          performance: {
            ...state.preferences.performance,
            [key]: value,
          },
        },
      }));
    },

    replacePreferences: (preferences) => {
      applyThemeToDOM(preferences.theme);
      set({ preferences: preferences });
    },
  })),
);

const isDataUrl = (url: unknown) =>
  typeof url === "string" && url.startsWith("data:") ? url : "";

/** Completes preferences from disk, which may come from an older version. */
export function parsePreferences(stored: unknown): AppPreferences {
  const p = (stored ?? {}) as Partial<AppPreferences>;
  return {
    ...DEFAULT_APP_PREFERENCES,
    ...p,
    // Up to 4.2.0 the path of the built-in image was stored, which changes
    // with every build.
    wheelImageUrl: isDataUrl(p.wheelImageUrl),
    baseImageUrl: isDataUrl(p.baseImageUrl),
    pedalImageUrl: isDataUrl(p.pedalImageUrl),
    pedalBindings: {
      ...DEFAULT_APP_PREFERENCES.pedalBindings,
      ...p.pedalBindings,
    },
    performance: {
      disableHardwareAcceleration:
        p.performance?.disableHardwareAcceleration ?? false,
      safeMode: p.performance?.safeMode ?? false,
    },
  };
}

/** Loads preferences from disk, then keeps the file up to date. */
export async function hydratePreferences() {
  const stored = await native.loadData("preferences");
  useAppPreferencesStore
    .getState()
    .replacePreferences(parsePreferences(stored));
  useAppPreferencesStore.subscribe(
    (state) => state.preferences,
    diskWriter("preferences"),
  );
}

const applyThemeToDOM = (theme: Theme) => {
  if (document.documentElement.getAttribute("data-theme") !== theme)
    document.documentElement.setAttribute("data-theme", theme);
};
