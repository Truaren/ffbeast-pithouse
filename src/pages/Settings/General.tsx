import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button, Select, ToggleSwitch } from "@/components/ui";
import { useHotkeyCapture } from "@/hooks/use-hotkey-capture";
import { hotkeyLabel } from "@/hotkey";
import { type AppSettings, errorText, native } from "@/native";
import { useAppPreferencesStore } from "@/stores";
import { useUpdateStore } from "@/stores/updateStore";

import { Group, Row, SwitchRow } from "./Row";

const WindowsSettings = () => {
  const [settings, setSettings] = useState<AppSettings>({
    minimizeToTray: false,
    startWithSystem: false,
  });

  useEffect(() => {
    native.getAppSettings().then(setSettings).catch(console.error);
  }, []);

  const change = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    native.setAppSettings(next).catch((e: unknown) => {
      setSettings(settings);
      toast.error("The setting was not saved", { description: errorText(e) });
    });
  };

  return (
    <Group title="Windows">
      <SwitchRow
        title="Start with Windows"
        note="Opens when you sign in"
        checked={settings.startWithSystem}
        onToggle={(startWithSystem) => change({ startWithSystem })}
      />
      <SwitchRow
        title="Keep running in the tray"
        note="Closing the window does not quit the app"
        checked={settings.minimizeToTray}
        onToggle={(minimizeToTray) => change({ minimizeToTray })}
      />
    </Group>
  );
};

const Hotkey = () => {
  const hotkey = useAppPreferencesStore((s) => s.preferences.centerWheelKey);
  const setHotkey = useAppPreferencesStore((s) => s.setCenterWheelKey);
  const { isCapturing, startCapture } = useHotkeyCapture();

  return (
    <Row
      title="Recenter hotkey"
      note={isCapturing ? "Esc to cancel" : "Works in games too"}
    >
      {hotkey && !isCapturing && <kbd>{hotkeyLabel(hotkey)}</kbd>}
      <Button
        variant={isCapturing ? "primary" : "secondary"}
        size="sm"
        onClick={startCapture}
      >
        {isCapturing ? "Press a key..." : hotkey ? "Change" : "Set key"}
      </Button>
      {hotkey && !isCapturing && (
        <Button variant="secondary" size="sm" onClick={() => setHotkey(null)}>
          Clear
        </Button>
      )}
    </Row>
  );
};

export const General = () => {
  const { autoCheckUpdates, updateChannel, performance } =
    useAppPreferencesStore((s) => s.preferences);
  const { setAutoCheckUpdates, setUpdateChannel, setPerformanceSetting } =
    useAppPreferencesStore.getState();
  const channel = updateChannel ?? "stable";
  const {
    checkForUpdate,
    isChecking,
    latestVersion,
    updateAvailable,
    setModalOpen,
  } = useUpdateStore();
  const versionNote = `Version ${__APP_VERSION__}${
    updateAvailable
      ? `, ${updateAvailable.version.replace(/^v/, "")} is available`
      : latestVersion
        ? ", up to date"
        : ""
  }`;

  return (
    <>
      <WindowsSettings />
      <Group title="Wheel">
        <Hotkey />
      </Group>
      <Group title="Updates">
        <Row title="Check for updates at start" note={versionNote}>
          {updateAvailable ? (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              Update
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={isChecking}
              onClick={() => void checkForUpdate(true)}
            >
              {isChecking ? "Checking..." : "Check now"}
            </Button>
          )}
          <ToggleSwitch
            label="Check for updates at start"
            hideLabel
            checked={autoCheckUpdates}
            onToggle={setAutoCheckUpdates}
          />
        </Row>
        <Row
          title="Update channel"
          note={
            channel === "preview"
              ? "Preview: also versions that are not released yet. They can have bugs"
              : "Stable: finished releases only"
          }
        >
          <Select
            label="Update channel"
            size="sm"
            value={channel}
            options={[
              { value: "stable", label: "Stable" },
              { value: "preview", label: "Preview" },
            ]}
            onChange={(value) => {
              setUpdateChannel(value === "preview" ? "preview" : "stable");
              void useUpdateStore.getState().checkForUpdate(true);
            }}
          />
        </Row>
      </Group>
      <Group title="If the app is slow">
        <SwitchRow
          title="Safe Mode"
          note="Turns off animations, shadows and blur"
          checked={performance.safeMode}
          onToggle={(on) => setPerformanceSetting("safeMode", on)}
        />
        <SwitchRow
          title="Turn off graphics acceleration"
          note="If the window flickers. Needs a restart of the app"
          checked={performance.disableHardwareAcceleration}
          onToggle={(on) =>
            setPerformanceSetting("disableHardwareAcceleration", on)
          }
        />
      </Group>
    </>
  );
};
