import "./style.scss";

import { useShallow } from "zustand/react/shallow";

import { Slider, ToggleSwitch } from "@/components/ui";
import { findWheelPad, useGamepads } from "@/hooks/use-gamepads";
import { useSettingUI } from "@/hooks/use-setting-ui";
import { useDeviceSettingsStore } from "@/stores";
import { SettingField } from "@/wheel";

/** Dead zones are raw values: half of the 16-bit joystick range. */
const ADC_MAX = 32767;

const AXIS_LABELS = ["Rx — Rotation X", "Ry — Rotation Y", "Rz — Rotation Z"];

export const Axes = () => {
  const { adc } = useDeviceSettingsStore(
    useShallow((s) => ({ adc: s.settings.adc })),
  );
  const setSetting = useSettingUI();
  const pad = findWheelPad(useGamepads());

  const getAxisValue = (index: number): number => {
    // Rx, Ry and Rz follow X, Y and Z.
    const raw = pad?.axes[index + 3];
    return raw === undefined ? 0 : ((raw + 1) / 2) * 100;
  };

  return (
    <div className="axes_page">
      <div className="axes_header_note">
        <i className="icon fi fi-sr-info" />
        <span>
          Configure analog axis calibration and button trigger thresholds.
          Enable Analog pins in the <strong>Pin Mapping</strong> page first.
        </span>
      </div>

      <div className="axes_list">
        {[0, 1, 2].map((index) => {
          const min = adc.rAxisMin?.[index] ?? 0;
          const max = adc.rAxisMax?.[index] ?? ADC_MAX;
          const smoothing = adc.rAxisSmoothing?.[index] ?? 0;
          const invert = (adc.rAxisInvert?.[index] ?? 0) === 1;
          const btnLow = adc.rAxisToButtonLow?.[index] ?? 0;
          const btnHigh = adc.rAxisToButtonHigh?.[index] ?? 100;
          const liveVal = getAxisValue(index);

          return (
            <div key={index} className="axis_card">
              <div className="axis_card_header">
                <i className="icon fi fi-sr-arrows-alt-h" />
                <h3>{AXIS_LABELS[index]}</h3>
                <span className="axis_live_pct">{liveVal.toFixed(1)}%</span>
              </div>

              {/* Live bar */}
              <div className="axis_bar_track">
                <div
                  className="axis_bar_fill"
                  style={{ width: `${liveVal}%` }}
                />
                {btnLow > 0 && (
                  <div
                    className="axis_threshold low"
                    style={{ left: `${btnLow}%` }}
                    title={`Button Low: ${btnLow}%`}
                  />
                )}
                {btnHigh < 100 && (
                  <div
                    className="axis_threshold high"
                    style={{ left: `${btnHigh}%` }}
                    title={`Button High: ${btnHigh}%`}
                  />
                )}
              </div>

              <div className="axis_settings">
                <div className="axis_row_two">
                  <Slider
                    label="Lower Dead Zone (raw)"
                    value={min}
                    max={Math.max(ADC_MAX, min)}
                    onValueCommit={(v) =>
                      void setSetting(SettingField.AdcMinDeadZone, v, index)
                    }
                    infoPanelProps={{
                      description:
                        "Raw values below this one count as 0%. Move the control to its low end and enter half of the value a joystick tester shows.",
                      impact:
                        "Helps eliminate noise at the low end of the axis travel.",
                    }}
                  />
                  <Slider
                    label="Upper Dead Zone (raw)"
                    value={max}
                    max={Math.max(ADC_MAX, max)}
                    onValueCommit={(v) =>
                      void setSetting(SettingField.AdcMaxDeadZone, v, index)
                    }
                    infoPanelProps={{
                      description:
                        "Raw values above this one count as 100%. Move the control to its high end and enter half of the value a joystick tester shows.",
                      impact:
                        "Helps reach true 100% output before physical endstop.",
                    }}
                  />
                </div>
                <div className="axis_row_two">
                  <Slider
                    isPro
                    label="Smoothing (%)"
                    value={smoothing}
                    onValueCommit={(v) =>
                      void setSetting(SettingField.AdcSmoothing, v, index)
                    }
                    infoPanelProps={{
                      description:
                        "Low-pass filter strength applied to the analog reading.",
                      impact:
                        "Reduces jitter at the cost of slight response lag.",
                    }}
                  />
                  <div className="axis_invert_wrap">
                    <ToggleSwitch
                      label="Invert Axis"
                      checked={invert}
                      onToggle={(checked) =>
                        void setSetting(
                          SettingField.AdcInvert,
                          checked ? 1 : 0,
                          index,
                        )
                      }
                    />
                  </div>
                </div>
                <div className="axis_row_two">
                  <Slider
                    label="Button Trigger Low (%)"
                    value={btnLow}
                    onValueCommit={(v) =>
                      void setSetting(SettingField.AdcToButtonLow, v, index)
                    }
                    infoPanelProps={{
                      description:
                        "Axis position (%) at which a 'low threshold' button press is triggered.",
                      impact:
                        "Set to 0 to disable. Useful for pedal bite-point buttons.",
                    }}
                  />
                  <Slider
                    label="Button Trigger High (%)"
                    value={btnHigh}
                    onValueCommit={(v) =>
                      void setSetting(SettingField.AdcToButtonHigh, v, index)
                    }
                    infoPanelProps={{
                      description:
                        "Axis position (%) at which a 'high threshold' button press is triggered.",
                      impact: "Set to 100 to disable.",
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
