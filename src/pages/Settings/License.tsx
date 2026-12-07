import { useState } from "react";
import { toast } from "sonner";

import { Button, Icon } from "@/components/ui";
import { errorText, native } from "@/native";
import { useAppPreferencesStore, useWheelStore } from "@/stores";
import { formatSerialKey } from "@/utils";

import { Group, Row } from "./Row";

const KEY_LENGTH = 26;

export const License = () => {
  const isPro = useAppPreferencesStore((s) => s.preferences.isPro);
  const isConnected = useWheelStore((s) => s.isConnected);
  const deviceId = useWheelStore((s) => s.deviceId);
  const firmware = useWheelStore((s) => s.firmwareVersion);
  const [key, setKey] = useState("");

  const activate = async () => {
    try {
      await native.wheelActivate(key);
      setKey("");
      // Only the wheel knows whether the key is valid. It reboots and then
      // reports its license state.
      toast.info("Key sent. The wheel reboots and then shows its license.");
    } catch (e) {
      toast.error("Activation failed", { description: errorText(e) });
    }
  };

  const copy = (id: string) =>
    navigator.clipboard
      .writeText(id)
      .then(() => toast.success("Device ID copied"))
      .catch((e: unknown) =>
        toast.error("Copying failed", { description: errorText(e) }),
      );

  return (
    <Group>
      <div className="settings_row banner">
        <Icon name="license" />
        <span className="settings_text">
          <b>{isPro ? "PRO license is active" : "Free version"}</b>
          <small>
            {isPro
              ? "Thank you for your support."
              : "A serial key unlocks all force settings."}
          </small>
        </span>
      </div>
      {!isPro && (
        <form
          className="settings_row"
          onSubmit={(e) => {
            e.preventDefault();
            void activate();
          }}
        >
          <label className="settings_text" htmlFor="serial-key">
            <b>Serial key</b>
            {!isConnected && <small>Connect the wheel to activate it</small>}
          </label>
          <input
            id="serial-key"
            type="text"
            placeholder="00000000-00000000-00000000"
            value={key}
            onChange={(e) => setKey(formatSerialKey(e.target.value))}
          />
          <Button
            type="submit"
            disabled={!isConnected || key.length !== KEY_LENGTH}
          >
            Activate
          </Button>
        </form>
      )}
      <Row title="Device ID">
        <span className="settings_value">{deviceId ?? "Not connected"}</span>
        {deviceId && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void copy(deviceId)}
          >
            Copy
          </Button>
        )}
      </Row>
      <Row title="Firmware">
        <span className="settings_value">{firmware ?? "Not connected"}</span>
      </Row>
    </Group>
  );
};
