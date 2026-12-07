/** What the user can do with profiles, with feedback and a way back. */
import { toast } from "sonner";

import { errorText } from "@/native";
import type { CommunityPreset } from "@/server";
import {
  useAppPreferencesStore,
  useDeviceSettingsStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";
import { adoptPreset } from "@/wheel";

const UNDO_MS = 7000;

/** One message at a time: only the last step can be undone. */
const tellWithUndo = (
  message: string,
  undo: () => void,
  description?: string,
) =>
  toast.success(message, {
    id: "profile-undo",
    description,
    duration: UNDO_MS,
    // Away from the buttons of the wheel in the top bar
    position: "bottom-right",
    action: { label: "Undo", onClick: undo },
  });

/** Remembers the selection and returns a function that goes back to it. */
function rememberSelection() {
  const { activeProfile, isDirty } = useProfileStore.getState();
  const { settings } = useDeviceSettingsStore.getState();
  const { preferences } = useAppPreferencesStore.getState();
  return {
    dropped:
      isDirty && activeProfile
        ? `Unsaved changes in "${activeProfile.name}" were dropped.`
        : undefined,
    restore: () =>
      useProfileStore
        .getState()
        .restoreSelection(activeProfile?.id ?? null, isDirty, {
          deviceSettings: settings,
          appPreferences: preferences,
        }),
  };
}

export function switchProfile(id: string) {
  const { activeProfile, profiles, setActiveProfile } =
    useProfileStore.getState();
  const profile = profiles.find((p) => p.id === id);
  if (!profile || activeProfile?.id === id) return;
  const { dropped, restore } = rememberSelection();
  setActiveProfile(id);
  tellWithUndo(`Switched to "${profile.name}"`, restore, dropped);
}

export function installPreset(
  preset: CommunityPreset,
  game: string,
  use: boolean,
) {
  const { preferences } = useAppPreferencesStore.getState();
  const { dropped, restore } = rememberSelection();
  const store = useProfileStore.getState();
  const profile = store.addProfile(
    {
      name: preset.name,
      game,
      presetId: preset.id,
      deviceSettings: adoptPreset(
        useWheelStore.getState().isConnected
          ? useDeviceSettingsStore.getState().settings
          : null,
        preset.deviceSettings,
        preferences.isPro,
      ),
      appPreferences: preferences,
    },
    use,
  );
  tellWithUndo(
    use
      ? `Installed "${profile.name}" and switched to it`
      : `Installed "${profile.name}". It is in My profiles.`,
    () => {
      const isActive =
        useProfileStore.getState().activeProfile?.id === profile.id;
      store.deleteProfile(profile.id);
      if (isActive) restore();
    },
    use ? dropped : undefined,
  );
}

/** Returns whether it worked. */
export function createProfile(name: string, game: string): boolean {
  if (!useWheelStore.getState().isConnected) {
    toast.error("Connect the wheel to create a profile from it.");
    return false;
  }
  try {
    const profile = useProfileStore.getState().addProfile(
      {
        name,
        game,
        deviceSettings: useDeviceSettingsStore.getState().settings,
        appPreferences: useAppPreferencesStore.getState().preferences,
      },
      true,
    );
    toast.success(`Created "${profile.name}"`);
    return true;
  } catch (e) {
    toast.error(errorText(e));
    return false;
  }
}

export function saveActiveProfile() {
  const { activeProfile, updateActiveProfile } = useProfileStore.getState();
  if (!activeProfile) return;
  updateActiveProfile(
    useDeviceSettingsStore.getState().settings,
    useAppPreferencesStore.getState().preferences,
  );
  toast.success(`Saved "${activeProfile.name}"`);
}

export function deleteProfile(id: string) {
  const { profiles, deleteProfile: remove } = useProfileStore.getState();
  const profile = profiles.find((p) => p.id === id);
  if (profile) tellWithUndo(`Deleted "${profile.name}"`, remove(id));
}

export async function importProfiles(file: File) {
  try {
    const count = useProfileStore.getState().importProfiles(await file.text());
    toast.success(
      count === 1 ? "Imported 1 profile" : `Imported ${count} profiles`,
    );
  } catch (e) {
    toast.error(errorText(e));
  }
}

/** Exports one profile, or all without an ID. */
export async function exportProfiles(id?: string) {
  try {
    const path = await useProfileStore.getState().exportProfiles(id);
    if (path) toast.success("Exported", { description: path });
  } catch (e) {
    toast.error(errorText(e));
  }
}
