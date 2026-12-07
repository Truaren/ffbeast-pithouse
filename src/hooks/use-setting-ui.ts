import { useCallback } from "react";
import { toast } from "sonner";

import { errorText, native } from "@/native";
import {
  useDeviceSettingsStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";
import type { SettingField } from "@/wheel";

/** Returns a function that changes one setting in the UI and on the wheel. */
export function useSettingUI() {
  return useCallback(async (field: SettingField, value: number, index = 0) => {
    const { settings, updateSetting, setSettings } =
      useDeviceSettingsStore.getState();
    updateSetting(field, value, index);

    if (useWheelStore.getState().isConnected) {
      try {
        await native.wheelWrite([{ field, index, value }]);
      } catch (e) {
        setSettings(settings);
        toast.error("Failed to apply setting", { description: errorText(e) });
        return;
      }
    }
    useProfileStore.getState().markDirty();
  }, []);
}
