import "./style.scss";

import { useShallow } from "zustand/react/shallow";

import { Select } from "@/components/ui";
import { useSettingUI } from "@/hooks/use-setting-ui";
import { useDeviceSettingsStore } from "@/stores";
import { SettingField } from "@/wheel";

const PIN_MODES = [
  { value: 0, label: "None" },
  { value: 1, label: "GPIO — Button Input" },
  { value: 2, label: "Analog — Axis Input" },
  { value: 3, label: "SPI CS — Chip Select" },
  { value: 4, label: "SPI SCK — Clock" },
  { value: 5, label: "SPI MISO — Data In" },
  { value: 6, label: "Enable Effects" },
  { value: 7, label: "Center Reset" },
  { value: 8, label: "Braking PWM" },
  { value: 9, label: "Effect LED" },
  { value: 10, label: "Reboot" },
];

const PIN_DESCRIPTIONS: Record<number, string> = {
  0: "Pin is not used.",
  1: "Digital button. Pulled up internally; connect to GND to press.",
  2: "Analog axis — reads ADC voltage and maps to an axis (configure in Axes tab).",
  3: "SPI Chip Select — used in SPI extension modes (configure in Protocol tab).",
  4: "SPI Clock — provides the SPI clock signal.",
  5: "SPI MISO — receives data from the shift register chain.",
  6: "Effects switch. Connecting the pin to GND disables all effects.",
  7: "Center reset. Connect to GND for 1 second to recenter the wheel.",
  8: "Braking PWM — outputs PWM signal for regenerative braking resistor.",
  9: "Effect LED. Not implemented by the firmware.",
  10: "Reboot. Connect to GND for 1 second to reboot the controller.",
};

const pinName = (index: number) =>
  index === 8 ? "Pin Z0" : `Pin ${index + 1}`;

export const Pins = () => {
  const { gpio } = useDeviceSettingsStore(
    useShallow((s) => ({ gpio: s.settings.gpio })),
  );
  const setSetting = useSettingUI();

  const pinModes =
    gpio.pinMode?.length >= 10 ? gpio.pinMode : new Array<number>(10).fill(0);

  const handleModeChange = async (pinIndex: number, value: number) => {
    await setSetting(SettingField.PinMode, value, pinIndex);
  };

  return (
    <div className="pins_page">
      <div className="pins_header_note">
        <i className="icon fi fi-sr-info" />
        <span>
          Assign function to each GPIO pin. Changes take effect after{" "}
          <strong>Save &amp; Reboot</strong>. Configure the SPI protocol in the{" "}
          <strong>SPI Protocol</strong> page, and analog axes in the{" "}
          <strong>Axis Setup</strong> page.
        </span>
      </div>

      <div className="pins_grid">
        {pinModes.map((mode, index) => (
          <div key={index} className="pin_card">
            <div className="pin_card_top">
              <span className="pin_badge">{pinName(index)}</span>
              <span className={`pin_status_dot ${mode > 0 ? "active" : ""}`} />
            </div>
            <Select
              className="shrink"
              label={`Function of ${pinName(index)}`}
              value={mode}
              options={PIN_MODES}
              onChange={(v) => void handleModeChange(index, Number(v))}
            />
            <p className="pin_desc">{PIN_DESCRIPTIONS[mode] ?? ""}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
