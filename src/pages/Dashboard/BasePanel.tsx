import { useShallow } from "zustand/react/shallow";

import { Slider, ToggleSwitch } from "@/components/ui";
import { useSettingUI } from "@/hooks/use-setting-ui";
import { useTorque } from "@/hooks/use-torque";
import {
  useAppPreferencesStore,
  useDeviceSettingsStore,
  useWheelStore,
} from "@/stores";
import { SettingField } from "@/wheel";

import { EditableTitle, ImageUpload } from "./shared";

/** The only part of the panel that renders on every torque update. */
const TorqueMeter = () => {
  const { percent, newtonMeters } = useTorque();

  return (
    <div className="dashboard_torque_meter">
      <div className="torque_label_row">
        <span className="torque_title">Output Torque</span>
      </div>
      <div className="torque_slider_row">
        <div className="torque_track_container">
          <div className="torque_track">
            <div className="torque_fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
        <span className="torque_percent">{percent.toFixed(0)} %</span>
      </div>
      <div className="torque_footer_row">
        <span
          className="torque_nm_value"
          title="Estimate for a motor with 15 Nm at full power"
        >
          ~{newtonMeters.toFixed(2)} Nm
        </span>
      </div>
    </div>
  );
};

export const BasePanel = () => {
  const deviceId = useWheelStore((s) => s.deviceId);
  const { name, image, setName, setImage } = useAppPreferencesStore(
    useShallow((s) => ({
      name: s.preferences.baseName,
      image: s.preferences.baseImageUrl,
      setName: s.setBaseName,
      setImage: s.setBaseImage,
    })),
  );
  const { strength, forceEnabled } = useDeviceSettingsStore(
    useShallow((s) => ({
      strength: s.settings.effects.totalEffectStrength,
      forceEnabled: s.settings.hardware.forceEnabled === 1,
    })),
  );
  const setSetting = useSettingUI();

  return (
    <div className="panel base_panel">
      <EditableTitle
        value={name}
        fallback="Wheel Base"
        classPrefix="base"
        onSave={setName}
      />

      <div className="base_content">
        <div className="base_image_placeholder">
          {image ? (
            <img src={image} alt="Base" className="base_img" />
          ) : (
            <i className="icon fi fi-rr-computer base_icon_placeholder" />
          )}
          <ImageUpload onPick={setImage} />
        </div>

        <div className={`base_controls ${forceEnabled ? "" : "disabled_look"}`}>
          <span className="control_label">Game Force Feedback Intensity</span>
          <div className="slider_with_value">
            <div className="slider_wrapper">
              <Slider
                label="Game Force Feedback Intensity"
                value={strength}
                hideLabel
                onValueCommit={(v) =>
                  void setSetting(SettingField.TotalEffectStrength, v)
                }
              />
            </div>
            <span className="slider_percent">{strength} %</span>
          </div>

          <TorqueMeter />

          <div className="work_mode_toggle">
            <ToggleSwitch
              label="Enable Forces (Requires Reboot)"
              checked={forceEnabled}
              onToggle={(checked) =>
                void setSetting(SettingField.ForceEnabled, checked ? 1 : 0)
              }
            />
          </div>
        </div>
      </div>
      <div className="base_footer">
        <span>Device ID: {deviceId ?? "Disconnected"}</span>
      </div>
    </div>
  );
};
