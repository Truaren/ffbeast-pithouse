import { toast } from "sonner";
import { create } from "zustand";

import { errorText, native, onNative, type Release } from "@/native";

import { flushWrites } from "./persist";
import { useAppPreferencesStore } from "./use-app-preferences-store";

export type InstallStep =
  | { step: "idle" }
  | { step: "downloading"; received: number; total: number }
  | { step: "installing" }
  | { step: "failed"; error: string };

interface UpdateStore {
  /** A newer release than this one. */
  updateAvailable: Release | null;
  /** The update window is shown. "Later" hides it, Settings shows it again. */
  isModalOpen: boolean;
  latestVersion: string | null;
  isChecking: boolean;
  hasCheckedOnStartup: boolean;
  install: InstallStep;
  setHasCheckedOnStartup: (checked: boolean) => void;
  setModalOpen: (open: boolean) => void;
  checkForUpdate: (showToastIfLatest?: boolean) => Promise<void>;
  /** Downloads, installs and restarts. Returns only if that failed. */
  installUpdate: () => Promise<void>;
}

let checkAgain: { showToastIfLatest: boolean } | null = null;

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  updateAvailable: null,
  isModalOpen: false,
  latestVersion: null,
  isChecking: false,
  hasCheckedOnStartup: false,
  install: { step: "idle" },
  setHasCheckedOnStartup: (checked) => set({ hasCheckedOnStartup: checked }),
  setModalOpen: (open) => set({ isModalOpen: open }),

  checkForUpdate: async (showToastIfLatest = false) => {
    // A check asked for while one runs (say, after a change of channel) runs
    // when it ends, so the answer always fits the current channel.
    if (get().isChecking) {
      checkAgain = { showToastIfLatest };
      return;
    }
    set({ isChecking: true });
    try {
      const channel =
        useAppPreferencesStore.getState().preferences.updateChannel ?? "stable";
      const release = await native.updateCheck(channel === "preview");
      set({ latestVersion: release.version });
      if (release.newer) set({ updateAvailable: release, isModalOpen: true });
      else {
        // An update offered by the other channel is gone.
        set({ updateAvailable: null, isModalOpen: false });
        if (showToastIfLatest) toast.success("You are on the latest version.");
      }
    } catch (e) {
      if (showToastIfLatest)
        toast.error("Failed to check for updates", {
          description: errorText(e),
        });
    } finally {
      set({ isChecking: false });
      const again = checkAgain;
      checkAgain = null;
      if (again) void get().checkForUpdate(again.showToastIfLatest);
    }
  },

  installUpdate: async () => {
    const release = get().updateAvailable;
    if (!release?.zip || get().install.step === "downloading") return;
    set({
      install: { step: "downloading", received: 0, total: release.zip.size },
    });
    const stops = [
      onNative("update:progress", ({ received, total }) =>
        set({ install: { step: "downloading", received, total } }),
      ),
      onNative("update:installing", () =>
        set({ install: { step: "installing" } }),
      ),
    ];
    try {
      // The app quits when the update is in place.
      await flushWrites();
      await native.updateInstall(release.zip);
      // The app quits right after a successful install.
      set({ install: { step: "installing" } });
    } catch (e) {
      set({ install: { step: "failed", error: errorText(e) } });
    } finally {
      stops.forEach((stop) => stop());
    }
  },
}));
