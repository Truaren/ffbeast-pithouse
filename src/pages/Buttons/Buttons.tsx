import "./style.scss";

import { useShallow } from "zustand/react/shallow";

import { Select } from "@/components/ui";
import { useSettingUI } from "@/hooks/use-setting-ui";
import { useDeviceSettingsStore } from "@/stores";
import { SettingField } from "@/wheel";

const BUTTON_MODES = [
  { value: 0, label: "None" },
  { value: 1, label: "Normal" },
  { value: 2, label: "Inverted" },
];

const MODE_COLORS: Record<number, string> = {
  0: "",
  1: "btn_mode_normal",
  2: "btn_mode_inverted",
};

export const Buttons = () => {
  const { gpio } = useDeviceSettingsStore(
    useShallow((s) => ({ gpio: s.settings.gpio })),
  );
  const setSetting = useSettingUI();

  const buttonModes =
    gpio.buttonMode?.length >= 32
      ? gpio.buttonMode
      : new Array<number>(32).fill(0);

  const handleModeChange = async (btnIndex: number, value: number) => {
    await setSetting(SettingField.ButtonMode, value, btnIndex);
  };

  return (
    <div className="buttons_page">
      <div className="buttons_header_note">
        <i className="icon fi fi-sr-info" />
        <span>
          Configure the mode for each of the 32 joystick buttons.{" "}
          <strong>None</strong> = disabled, <strong>Normal</strong> = active
          high, <strong>Inverted</strong> = active low.
        </span>
      </div>

      <div className="buttons_grid">
        {buttonModes.map((mode, index) => (
          <div key={index} className={`btn_card ${MODE_COLORS[mode] ?? ""}`}>
            <span className="btn_number">B{index + 1}</span>
            <Select
              className="shrink"
              size="sm"
              label={`Mode of button ${index + 1}`}
              value={mode}
              options={
                mode < BUTTON_MODES.length
                  ? BUTTON_MODES
                  : [
                      ...BUTTON_MODES,
                      { value: mode, label: `Unsupported (${mode})` },
                    ]
              }
              onChange={(v) => void handleModeChange(index, Number(v))}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
