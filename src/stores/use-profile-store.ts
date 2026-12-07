import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";

import { PROFILE_EXPORT_VERSION } from "@/config";
import { native } from "@/native";
import type { Profile, ProfilePreferences } from "@/types";
import type { DeviceSettings } from "@/wheel";

import { diskWriter } from "./persist";

/** What goes to the wheel and the pedal bindings when a profile is applied. */
export type ApplyRequest = Pick<
  Profile,
  "name" | "deviceSettings" | "appPreferences"
>;

interface ProfileStore {
  profiles: Profile[];
  activeProfile: Profile | null;
  isDirty: boolean;
  /**
   * The last request to apply settings; every request is a new object.
   * Renaming or saving the active profile replaces it but must not apply it,
   * so watching `activeProfile` would be wrong.
   */
  toApply: ApplyRequest | null;

  /** Adds a profile and returns it. `use` also selects and applies it. */
  addProfile(profile: Omit<Profile, "id">, use: boolean): Profile;
  /** Returns the copy, which is placed next to the original. */
  duplicateProfile(id: string): Profile;
  updateActiveProfile(
    settings: DeviceSettings,
    preferences: ProfilePreferences,
  ): void;
  /** Selects a profile and applies it to the wheel. */
  setActiveProfile(id: string): void;
  /** Selects a profile the wheel already runs with, or none. */
  markActive(id: string | null): void;
  /** Goes back to an earlier selection, including its unsaved changes. */
  restoreSelection(
    id: string | null,
    isDirty: boolean,
    settings: Omit<ApplyRequest, "name">,
  ): void;
  renameProfile(id: string, newName: string): void;
  setGame(id: string, game: string): void;
  /** Marks a profile as default, or clears the mark if it already is. */
  toggleDefaultProfile(id: string): void;
  /** Returns a function that brings the profile back. */
  deleteProfile(id: string): () => void;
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

const insertAt = <T>(list: T[], index: number, item: T): T[] => [
  ...list.slice(0, index),
  item,
  ...list.slice(index),
];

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
    game: typeof value.game === "string" ? value.game : undefined,
    presetId: typeof value.presetId === "string" ? value.presetId : undefined,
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
    toApply: null,

    addProfile: (draft, use) => {
      const name = draft.name.trim();
      if (!name) throw new Error("Profile name cannot be empty.");
      const profile: Profile = {
        ...draft,
        id: crypto.randomUUID(),
        name,
        deviceSettings: structuredClone(draft.deviceSettings),
        appPreferences: structuredClone(pickPreferences(draft.appPreferences)),
      };
      set((s) => ({ profiles: [...s.profiles, profile] }));
      if (use) get().setActiveProfile(profile.id);
      return profile;
    },

    duplicateProfile: (id) => {
      const { profiles } = get();
      const index = profiles.findIndex((p) => p.id === id);
      if (index < 0) throw new Error(`Profile with id '${id}' not found.`);
      const copy: Profile = {
        ...structuredClone(profiles[index]),
        id: crypto.randomUUID(),
        name: `${profiles[index].name} copy`,
        isDefault: false,
        presetId: undefined,
      };
      set({ profiles: insertAt(profiles, index + 1, copy) });
      return copy;
    },

    setActiveProfile: (id) => {
      const profile = get().profiles.find((p) => p.id === id);
      if (!profile) throw new Error(`Profile with id '${id}' not found.`);
      const { name, deviceSettings, appPreferences } = profile;
      set({
        activeProfile: profile,
        isDirty: false,
        toApply: { name, deviceSettings, appPreferences },
      });
    },

    restoreSelection: (id, isDirty, settings) => {
      const profile = get().profiles.find((p) => p.id === id) ?? null;
      set({
        activeProfile: profile,
        isDirty: isDirty && profile !== null,
        toApply: { name: profile?.name ?? "previous settings", ...settings },
      });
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

    setGame: (id, game) => {
      const change = (p: Profile) => (p.id === id ? { ...p, game } : p);
      set((s) => ({
        profiles: s.profiles.map(change),
        activeProfile: s.activeProfile && change(s.activeProfile),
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
    deleteProfile: (id) => {
      const { profiles, activeProfile, isDirty } = get();
      const index = profiles.findIndex((p) => p.id === id);
      if (index < 0) return () => undefined;
      const profile = profiles[index];
      const wasActive = activeProfile?.id === id;
      set({
        profiles: profiles.filter((p) => p.id !== id),
        ...(wasActive ? { activeProfile: null, isDirty: false } : {}),
      });
      return () =>
        set((s) => ({
          profiles: insertAt(s.profiles, index, {
            ...profile,
            // Another one may have been marked in the meantime.
            isDefault:
              profile.isDefault && !s.profiles.some((p) => p.isDefault),
          }),
          ...(wasActive && !s.activeProfile
            ? { activeProfile: profile, isDirty }
            : {}),
        }));
    },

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
