import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";

import { MAX_PROFILE_SLOTS, PROFILE_EXPORT_VERSION } from "@/config";
import { native } from "@/native";
import type { Profile, ProfilePreferences } from "@/types";
import type { DeviceSettings } from "@/wheel";

import { diskWriter } from "./persist";

interface ProfileStore {
  profiles: Profile[];
  activeProfile: Profile | null;
  isDirty: boolean;
  /**
   * Counts requests to apply the active profile to the wheel. Renaming or
   * saving the active profile replaces the object but must not apply it, so
   * watching `activeProfile` would be wrong.
   */
  applyRequests: number;

  /** Creates a profile, selects it and applies it. */
  createProfile(
    name: string,
    settings: DeviceSettings,
    preferences: ProfilePreferences,
  ): void;
  updateActiveProfile(
    settings: DeviceSettings,
    preferences: ProfilePreferences,
  ): void;
  /** Selects a profile and applies it to the wheel. */
  setActiveProfile(id: string): void;
  /** Selects a profile the wheel already runs with, or none. */
  markActive(id: string | null): void;
  renameProfile(id: string, newName: string): void;
  /** Marks a profile as default, or clears the mark if it already is. */
  toggleDefaultProfile(id: string): void;
  deleteProfile(id: string): void;
  markDirty(): void;
  /** Returns the saved path, or null if the user cancelled. */
  exportProfiles(id?: string): Promise<string | null>;
  /** Returns the number of imported profiles. */
  importProfiles(json: string): number;
}

const pickPreferences = (p: ProfilePreferences): ProfilePreferences => ({
  pedalBindings: p.pedalBindings,
  hiddenPedals: p.hiddenPedals,
  invertedPedals: p.invertedPedals,
  isPro: p.isPro,
  wheelName: p.wheelName,
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Accepts anything from a file and returns a usable profile, or null. */
export function parseProfile(value: unknown): Omit<Profile, "id"> | null {
  if (
    !isRecord(value) ||
    typeof value.name !== "string" ||
    !isRecord(value.deviceSettings) ||
    !isRecord(value.deviceSettings.effects) ||
    !isRecord(value.deviceSettings.hardware)
  ) {
    return null;
  }
  return {
    name: value.name,
    isDefault: value.isDefault === true,
    deviceSettings: value.deviceSettings as unknown as DeviceSettings,
    appPreferences: pickPreferences(
      isRecord(value.appPreferences) ? value.appPreferences : {},
    ),
  };
}

export const useProfileStore = create<ProfileStore>()(
  subscribeWithSelector((set, get) => ({
    profiles: [],
    activeProfile: null,
    isDirty: false,
    applyRequests: 0,

    createProfile: (name, settings, preferences) => {
      if (get().profiles.length >= MAX_PROFILE_SLOTS)
        throw new Error(
          `Cannot create more than ${MAX_PROFILE_SLOTS} profiles.`,
        );
      if (!name.trim()) throw new Error("Profile name cannot be empty.");
      const profile: Profile = {
        id: crypto.randomUUID(),
        name: name.trim(),
        deviceSettings: structuredClone(settings),
        appPreferences: structuredClone(pickPreferences(preferences)),
      };
      set((s) => ({
        profiles: [...s.profiles, profile],
        activeProfile: profile,
        isDirty: false,
        applyRequests: s.applyRequests + 1,
      }));
    },

    setActiveProfile: (id) => {
      const profile = get().profiles.find((p) => p.id === id);
      if (!profile) throw new Error(`Profile with id '${id}' not found.`);
      set((s) => ({
        activeProfile: profile,
        isDirty: false,
        applyRequests: s.applyRequests + 1,
      }));
    },

    markActive: (id) =>
      set((s) => ({
        activeProfile: s.profiles.find((p) => p.id === id) ?? null,
        isDirty: false,
      })),

    updateActiveProfile: (settings, preferences) => {
      const { activeProfile } = get();
      if (!activeProfile) throw new Error("No active profile to update.");
      const updated: Profile = {
        ...activeProfile,
        deviceSettings: structuredClone(settings),
        appPreferences: structuredClone(pickPreferences(preferences)),
      };
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === updated.id ? updated : p)),
        activeProfile: updated,
        isDirty: false,
      }));
    },

    renameProfile: (id, newName) => {
      const name = newName.trim();
      if (!name) throw new Error("Profile name cannot be empty.");
      const rename = (p: Profile) => (p.id === id ? { ...p, name } : p);
      set((s) => ({
        profiles: s.profiles.map(rename),
        activeProfile: s.activeProfile && rename(s.activeProfile),
      }));
    },

    toggleDefaultProfile: (id) => {
      const mark = (p: Profile): Profile => ({
        ...p,
        isDefault: p.id === id && !p.isDefault,
      });
      set((s) => ({
        profiles: s.profiles.map(mark),
        activeProfile: s.activeProfile && mark(s.activeProfile),
      }));
    },

    // The wheel keeps its current settings; nothing else gets applied.
    deleteProfile: (id) =>
      set((s) => ({
        profiles: s.profiles.filter((p) => p.id !== id),
        ...(s.activeProfile?.id === id
          ? { activeProfile: null, isDirty: false }
          : {}),
      })),

    markDirty: () => {
      const { isDirty, activeProfile } = get();
      if (!isDirty && activeProfile) set({ isDirty: true });
    },

    exportProfiles: async (id) => {
      const data = get().profiles.filter((p) => !id || p.id === id);
      if (data.length === 0) throw new Error("No profiles to export.");
      const content = {
        version: PROFILE_EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        // IDs are regenerated on import.
        profiles: data.map((p) => ({ ...p, id: undefined })),
      };
      return native.exportJson(
        `profiles-${data.length === 1 ? data[0].name : "backup"}.json`,
        JSON.stringify(content, null, 2),
      );
    },

    importProfiles: (json) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error("Import failed: Invalid JSON format.");
      }
      const list =
        isRecord(parsed) && Array.isArray(parsed.profiles)
          ? parsed.profiles.map(parseProfile).filter((p) => p !== null)
          : [];
      if (list.length === 0)
        throw new Error("Import failed: No profiles found in the file.");
      if (get().profiles.length + list.length > MAX_PROFILE_SLOTS)
        throw new Error(
          `Import failed: Cannot keep more than ${MAX_PROFILE_SLOTS} profiles.`,
        );
      const added = list.map((p) => ({
        ...p,
        isDefault: false,
        id: crypto.randomUUID(),
      }));
      set((s) => ({ profiles: [...s.profiles, ...added] }));
      return added.length;
    },
  })),
);

/** Loads profiles from disk, then keeps the file up to date. */
export async function hydrateProfiles() {
  const stored = await native.loadData("profiles");
  if (Array.isArray(stored)) {
    const profiles = stored.flatMap((value: unknown): Profile[] => {
      const profile = parseProfile(value);
      if (!profile) return [];
      const { id } = value as { id?: unknown };
      return [
        { ...profile, id: typeof id === "string" ? id : crypto.randomUUID() },
      ];
    });
    useProfileStore.setState({ profiles });
  }
  useProfileStore.subscribe((s) => s.profiles, diskWriter("profiles"));
}
