/** Presets of the community. Kept while the app runs, so they show at once. */
import { toast } from "sonner";
import { create } from "zustand";

import { errorText } from "@/native";
import {
  type CommunityPreset,
  fetchPresets,
  likePreset,
  matchesSearch,
  recordInstall,
} from "@/server";

import type { GameCovers } from "./games";

export type Sort = "installs" | "likes" | "name";

export interface Filter {
  /** Empty for all games. */
  game: string;
  sort: Sort;
  search: string;
}

export const filterPresets = (
  presets: CommunityPreset[],
  { game, sort, search }: Filter,
  covers: GameCovers,
) =>
  presets
    .filter(
      (p) =>
        (game === "" || covers.ofPreset(p) === game) &&
        matchesSearch(p, search),
    )
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : b[sort] - a[sort],
    );

interface PresetStore {
  /** Null until the first load finished. */
  presets: CommunityPreset[] | null;
  error: string | null;
  isLoading: boolean;
  load(): Promise<void>;
  like(preset: CommunityPreset): Promise<void>;
  countInstall(preset: CommunityPreset): void;
}

export const usePresetStore = create<PresetStore>()((set, get) => {
  const patch = (id: string, change: Partial<CommunityPreset>) =>
    set((s) => ({
      presets:
        s.presets?.map((p) => (p.id === id ? { ...p, ...change } : p)) ?? null,
    }));

  return {
    presets: null,
    error: null,
    isLoading: false,

    load: async () => {
      if (get().isLoading) return;
      set({ isLoading: true });
      try {
        set({ presets: await fetchPresets(), error: null });
      } catch (e) {
        set({ error: errorText(e) });
      } finally {
        set({ isLoading: false });
      }
    },

    like: async (preset) => {
      if (preset.hasLiked) return;
      patch(preset.id, { hasLiked: true, likes: preset.likes + 1 });
      try {
        const likes = await likePreset(preset.id);
        if (likes !== undefined) patch(preset.id, { likes });
      } catch (e) {
        patch(preset.id, { hasLiked: false, likes: preset.likes });
        toast.error("Your like was not sent", { description: errorText(e) });
      }
    },

    // Only a counter; the preset is installed either way.
    countInstall: (preset) => {
      recordInstall(preset.id)
        .then(() => patch(preset.id, { installs: preset.installs + 1 }))
        .catch(console.error);
    },
  };
});
