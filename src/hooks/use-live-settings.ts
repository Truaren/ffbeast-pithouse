import {
  useDeviceSettingsStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";

/**
 * The current settings, including changes that are not saved yet. Null if they
 * mean nothing: without a wheel, the app starts with placeholders.
 */
export const useLiveSettings = () => {
  const settings = useDeviceSettingsStore((s) => s.settings);
  const isConnected = useWheelStore((s) => s.isConnected);
  const isDirty = useProfileStore((s) => s.isDirty);
  return isConnected || isDirty ? settings : null;
};
