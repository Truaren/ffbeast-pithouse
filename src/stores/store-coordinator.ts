import { toast } from "sonner";

import { errorText, native, onNative } from "@/native";
import { logInfo } from "@/ui-log";
import { formatDeviceId } from "@/utils";
import {
  applyWrites,
  matchesProfile,
  profileWrites,
  type SettingWrite,
  type WheelSnapshot,
} from "@/wheel";

import { useAppPreferencesStore } from "./use-app-preferences-store";
import { useDeviceSettingsStore } from "./use-device-settings-store";
import { type ApplyRequest, useProfileStore } from "./use-profile-store";
import { useWheelStore } from "./use-wheel-store";

/** Connects the backend and the stores. Returns a function that stops it. */
export function initStoreCoordinator() {
  let firstConnection = true;
  let applying = false;

  /**
   * The wheel is the source of truth: connecting shows what it runs with. The
   * only thing written is the profile the user marked as default, once per app
   * start.
   */
  const handleConnected = ({ license, settings }: WheelSnapshot) => {
    const v = license.firmwareVersion;
    useDeviceSettingsStore.getState().setSettings(settings);
    useAppPreferencesStore.getState().setIsPro(license.isRegistered);
    useWheelStore.setState({
      isConnected: true,
      deviceId: formatDeviceId(license.deviceId),
      firmwareVersion: `${v.major}.${v.minor}.${v.patch}`,
    });

    const store = useProfileStore.getState();
    const byDefault = store.profiles.find((p) => p.isDefault);
    const wasFirst = firstConnection;
    firstConnection = false;

    const matching = [store.activeProfile, byDefault, ...store.profiles].find(
      (p) => p && matchesProfile(settings, p.deviceSettings),
    );
    if (
      wasFirst &&
      byDefault &&
      !store.activeProfile &&
      matching !== byDefault
    ) {
      store.setActiveProfile(byDefault.id);
    } else {
      store.markActive(matching?.id ?? null);
    }
  };

  const applyToWheel = async (
    request: ApplyRequest,
    writes: SettingWrite[],
  ) => {
    if (!useWheelStore.getState().isConnected) return;
    try {
      await native.wheelWrite(writes);
    } catch (e) {
      toast.error(`Failed to apply "${request.name}"`, {
        description: errorText(e),
      });
      // Show what the wheel really runs with.
      const snapshot = await native.wheelSnapshot().catch(() => null);
      if (snapshot && useProfileStore.getState().toApply === request)
        useDeviceSettingsStore.getState().setSettings(snapshot.settings);
    }
  };

  // The backend may handle calls in any order. One after the other, the wheel
  // always ends up with the profile that was chosen last.
  let queue = Promise.resolve();

  const apply = (request: ApplyRequest) => {
    const { preferences, replacePreferences } =
      useAppPreferencesStore.getState();
    const own = request.appPreferences;
    applying = true;
    replacePreferences({
      ...preferences,
      pedalBindings: own.pedalBindings ?? preferences.pedalBindings,
      hiddenPedals: own.hiddenPedals ?? preferences.hiddenPedals,
      invertedPedals: own.invertedPedals ?? preferences.invertedPedals,
    });
    applying = false;

    const writes = profileWrites(request.deviceSettings);
    logInfo(`profile "${request.name}" applied, ${writes.length} values`);
    const { settings, setSettings } = useDeviceSettingsStore.getState();
    setSettings(applyWrites(settings, writes));
    queue = queue.then(() => applyToWheel(request, writes));
  };

  const unsubscribers = [
    onNative("wheel:connected", handleConnected),
    onNative("wheel:disconnected", () =>
      useWheelStore.setState({
        isConnected: false,
        deviceState: null,
        deviceId: null,
        firmwareVersion: null,
      }),
    ),
    onNative("wheel:state", (deviceState) =>
      useWheelStore.setState({ deviceState }),
    ),
    useProfileStore.subscribe(
      (s) => s.toApply,
      (request) => request && apply(request),
    ),
    useAppPreferencesStore.subscribe(
      (s) => s.preferences,
      (next, previous) => {
        // Only these belong to a profile; a new theme does not change it.
        const changed =
          next.pedalBindings !== previous.pedalBindings ||
          next.hiddenPedals !== previous.hiddenPedals ||
          next.invertedPedals !== previous.invertedPedals;
        if (changed && !applying) useProfileStore.getState().markDirty();
      },
    ),
  ];

  // The wheel may have connected before the window was ready to listen.
  native
    .wheelSnapshot()
    .then((snapshot) => {
      if (snapshot && !useWheelStore.getState().isConnected)
        handleConnected(snapshot);
    })
    .catch((e: unknown) => {
      console.error("Failed to query the wheel:", errorText(e));
    });

  return () => unsubscribers.forEach((stop) => stop());
}
