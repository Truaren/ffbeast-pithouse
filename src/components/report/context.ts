import {
  useAppPreferencesStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";

/**
 * What the UI knows that helps to understand a problem. Pictures are left
 * out: they are large and private.
 */
export function reportContext() {
  const {
    wheelImageUrl,
    baseImageUrl,
    pedalImageUrl,
    autoProfiles,
    ...preferences
  } = useAppPreferencesStore.getState().preferences;
  const { profiles, activeProfile, isDirty } = useProfileStore.getState();
  const wheel = useWheelStore.getState();
  return {
    page: window.location.hash || "#/",
    window: `${window.innerWidth}x${window.innerHeight} at ${window.devicePixelRatio}x`,
    language: navigator.language,
    customImages: {
      wheel: wheelImageUrl !== "",
      base: baseImageUrl !== "",
      pedals: pedalImageUrl !== "",
    },
    preferences,
    autoProfiles: autoProfiles.length,
    profiles: {
      count: profiles.length,
      active: activeProfile?.name ?? null,
      default: profiles.find((p) => p.isDefault)?.name ?? null,
      unsavedChanges: isDirty,
    },
    wheel: {
      connected: wheel.isConnected,
      firmware: wheel.firmwareVersion,
      state: wheel.deviceState,
    },
  };
}
