import { useEffect } from "react";
import { toast } from "sonner";

import { native, onNative } from "@/native";
import { useAppPreferencesStore, useProfileStore } from "@/stores";

/**
 * Switches the profile when a configured game starts. Only then: a profile the
 * user picks while the game runs stays selected.
 */
export function useAutoProfiles() {
  const rules = useAppPreferencesStore((s) => s.preferences.autoProfiles);

  useEffect(
    () =>
      onNative("game:changed", (executable) => {
        if (!executable) return;
        const rule = useAppPreferencesStore
          .getState()
          .preferences.autoProfiles.find((r) => r.exeName === executable);
        const { profiles, activeProfile, setActiveProfile } =
          useProfileStore.getState();
        const profile = profiles.find((p) => p.id === rule?.profileId);
        if (!profile || profile.id === activeProfile?.id) return;
        setActiveProfile(profile.id);
        toast.info(`${executable}: switched to "${profile.name}"`);
      }),
    [],
  );

  useEffect(() => {
    void native.watchGames(rules.map((r) => r.exeName));
  }, [rules]);
}
