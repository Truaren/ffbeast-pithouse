import "./style.scss";

import { useShallow } from "zustand/react/shallow";

import { Select, Slider } from "@/components/ui";
import { useSettingUI } from "@/hooks/use-setting-ui";
import { useDeviceSettingsStore } from "@/stores";
import { SettingField } from "@/wheel";

const EXTENSION_MODES = [
  { value: 0, label: "None — No extension" },
  { value: 1, label: "Custom SPI" },
] as const;

const SPI_MODES = [0, 1, 2, 3].map((value) => ({
  value,
  label: `Mode ${value}`,
}));
const LATCH_MODES = [
  { value: 0, label: "Latch UP" },
  { value: 1, label: "Latch DOWN" },
];

const PROTOCOL_DOCS: Record<
  string,
  { desc: string; compat: string; config: string; tips: string }
> = {
  none: {
    desc: "No extension connected. The device operates in standalone mode using only its built-in controls.",
    compat: "All FFBeast base configurations without additional button boxes.",
    config: "No additional configuration required.",
    tips: "Select a protocol only if you have external shift registers or button boards connected to the GPIO pins.",
  },
  custom: {
    desc: "Custom SPI protocol with user-defined parameters. Allows full control over SPI timing.",
    compat:
      "Any SPI-capable shift register or button board. Requires correct pin assignments on the Pins tab.",
    config:
      "Set SPI Mode, Latch polarity, and timing delays according to your device's datasheet.",
    tips: "74HC165 registers usually need Latch DOWN, CD4021 registers Latch UP. Start with Mode 0 and a delay of 10µs.",
  },
};

const detailKeys = ["none", "custom"];

export const Protocol = () => {
  const { gpio } = useDeviceSettingsStore(
    useShallow((s) => ({ gpio: s.settings.gpio })),
  );
  const setSetting = useSettingUI();

  // No local state for extensionMode to avoid cascading renders

  const handleModeChange = async (value: number) => {
    await setSetting(SettingField.ExtensionMode, value);
  };

  const currentExtensionMode = gpio.extensionMode ?? 0;
  const showSPI = currentExtensionMode === 1;
  const docKey = detailKeys[currentExtensionMode] ?? "none";
  const doc = PROTOCOL_DOCS[docKey];
  const modeLabel =
    EXTENSION_MODES.find((m) => m.value === currentExtensionMode)?.label ??
    "None";

  return (
    <div className="protocol_page">
      {/* Extension Mode */}
      <div className="proto_card">
        <div className="proto_card_header">
          <i className="icon fi fi-sr-plug" />
          <h2>Extension Mode</h2>
        </div>
        <div className="proto_card_body">
          <p className="proto_desc">
            Select the button/axis extension protocol for your connected
            hardware.
          </p>
          <div className="proto_select_row">
            <span className="proto_label">Protocol</span>
            <Select
              label="Protocol"
              className="proto_select"
              value={currentExtensionMode}
              options={EXTENSION_MODES}
              onChange={(v) => void handleModeChange(Number(v))}
            />
          </div>
        </div>
      </div>

      {/* SPI Config */}
      {showSPI && (
        <div className="proto_card">
          <div className="proto_card_header">
            <i className="icon fi fi-sr-settings-sliders" />
            <h2>SPI Configuration</h2>
          </div>
          <div className="proto_card_body">
            <div className="proto_grid">
              <div className="proto_field">
                <span className="proto_label">SPI Mode</span>
                <Select
                  label="SPI Mode"
                  value={gpio.spiMode}
                  options={SPI_MODES}
                  onChange={(v) =>
                    void setSetting(SettingField.SpiMode, Number(v))
                  }
                />
              </div>
              <div className="proto_field">
                <span className="proto_label">Latch Mode</span>
                <Select
                  label="Latch Mode"
                  value={gpio.spiLatchMode}
                  options={LATCH_MODES}
                  onChange={(v) =>
                    void setSetting(SettingField.SpiLatchMode, Number(v))
                  }
                />
              </div>
            </div>
            <div className="proto_sliders">
              <Slider
                label="Latch Delay (µs)"
                value={gpio.spiLatchDelay ?? 5}
                min={0}
                max={50}
                onValueCommit={(v) =>
                  void setSetting(SettingField.SpiLatchDelay, v)
                }
                infoPanelProps={{
                  description:
                    "Time the latch pin is held active before SPI clock starts.",
                  impact:
                    "Increase if your shift register misses the first bit.",
                }}
              />
              <Slider
                label="Clock Pulse Length (µs)"
                value={gpio.spiClkPulseLength ?? 5}
                min={0}
                max={50}
                onValueCommit={(v) =>
                  void setSetting(SettingField.SpiClkPulseLength, v)
                }
                infoPanelProps={{
                  description: "Duration of each SPI clock pulse high state.",
                  impact:
                    "Increase for slower/older ICs. Minimum is usually 1µs.",
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Protocol Documentation */}
      <div className="proto_card proto_doc_card">
        <div className="proto_card_header">
          <i className="icon fi fi-sr-info" />
          <h2>{modeLabel}</h2>
        </div>
        <div className="proto_card_body proto_doc_body">
          {[
            { title: "Description", text: doc.desc },
            { title: "Compatible Devices", text: doc.compat },
            { title: "Configuration", text: doc.config },
            { title: "Tips", text: doc.tips },
          ].map(({ title, text }) => (
            <div key={title} className="proto_doc_section">
              <h4 className="proto_doc_title">{title}</h4>
              <p className="proto_doc_text">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
