import { useEffect, useState } from "react";
import { toast } from "sonner";

import { hotkeyFromEvent } from "@/hotkey";
import { errorText } from "@/native";
import { useAppPreferencesStore } from "@/stores";

/** Lets the user press a key to become the recenter hotkey. */
export function useHotkeyCapture() {
  const [isCapturing, setIsCapturing] = useState(false);

  useEffect(() => {
    if (!isCapturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setIsCapturing(false);
        return;
      }
      try {
        const hotkey = hotkeyFromEvent(e);
        if (!hotkey) return;
        useAppPreferencesStore.getState().setCenterWheelKey(hotkey);
        setIsCapturing(false);
      } catch (error) {
        toast.error(errorText(error), { id: "hotkey" });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isCapturing]);

  return { isCapturing, startCapture: () => setIsCapturing(true) };
}
