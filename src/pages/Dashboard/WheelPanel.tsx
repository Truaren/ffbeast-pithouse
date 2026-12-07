import { useState } from "react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";

import defaultWheel from "@/assets/default_wheel.png";
import { Button, Slider } from "@/components/ui";
import { useHotkeyCapture } from "@/hooks/use-hotkey-capture";
import { useSettingUI } from "@/hooks/use-setting-ui";
import { hotkeyLabel } from "@/hotkey";
import { errorText, native } from "@/native";
import {
  useAppPreferencesStore,
  useDeviceSettingsStore,
  useWheelStore,
} from "@/stores";
import { SettingField } from "@/wheel";

import { EditableTitle, ImageUpload } from "./shared";

const MIN_ANGLE = 90;
const MAX_ANGLE = 2700;

const SteeringGauge = ({ angle, range }: { angle: number; range: number }) => {
  // Small ranges get a shorter bar.
  const barWidth = (Math.min(Math.max(range, 90), 1080) / 1080) * 100;
  const position = Math.max(0, Math.min(100, (angle / range + 0.5) * 100));

  return (
    <div className="steering_gauge_container">
      <div className="steering_gauge_track" style={{ width: `${barWidth}%` }}>
        <div className="steering_gauge_tic tic_25" />
        <div className="steering_gauge_tic tic_75" />
        <div className="steering_gauge_center" />
        <div
          className="steering_gauge_fill"
          style={{
            left: `${Math.min(50, position)}%`,
            width: `${Math.abs(position - 50)}%`,
          }}
        />
        <div
          className="steering_gauge_pointer"
          style={{ left: `${position}%` }}
        />
      </div>
    </div>
  );
};

/** The only part of the panel that renders on every position update. */
const LivePosition = () => {
  const angle = useWheelStore((s) => s.deviceState?.positionDegrees ?? 0);
  const range = useDeviceSettingsStore((s) => s.settings.effects.motionRange);
  const { image, setWheelImage } = useAppPreferencesStore(
    useShallow((s) => ({
      image: s.preferences.wheelImageUrl,
      setWheelImage: s.setWheelImage,
    })),
  );

  return (
    <>
      <div className="angle_display">
        <span className="angle_value">{Math.round(angle)}°</span>
      </div>
      <SteeringGauge angle={angle} range={range} />
      <div className="wheel_image_container">
        <div className="wheel_img_wrapper">
          <img
            src={image || defaultWheel}
            alt="Steering Wheel"
            className="wheel_img"
            style={{ transform: `rotate(${angle}deg)` }}
          />
          <ImageUpload onPick={setWheelImage} />
        </div>
      </div>
    </>
  );
};

const RecenterBinding = () => {
  const { hotkey, setHotkey } = useAppPreferencesStore(
    useShallow((s) => ({
      hotkey: s.preferences.centerWheelKey,
      setHotkey: s.setCenterWheelKey,
    })),
  );
  const { isCapturing, startCapture } = useHotkeyCapture();

  return (
    <Button
      variant="secondary"
      size="sm"
      className="recenter_bind_btn"
      onClick={(e) => {
        if (e.shiftKey) setHotkey(null);
        else startCapture();
      }}
      title="Click to bind. Shift+Click to unbind."
    >
      {isCapturing
        ? "Press any key..."
        : hotkey
          ? `Bind: ${hotkeyLabel(hotkey)}`
          : "Bind Recenter"}
    </Button>
  );
};

export const WheelPanel = () => {
  const { name, setName } = useAppPreferencesStore(
    useShallow((s) => ({
      name: s.preferences.wheelName,
      setName: s.setWheelName,
    })),
  );
  const range = useDeviceSettingsStore((s) => s.settings.effects.motionRange);
  const setSetting = useSettingUI();
  /** Range being typed or dragged, or null. */
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (value: number) => {
    setDraft(null);
    if (!Number.isFinite(value)) return;
    const next = Math.round(Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, value)));
    if (next !== range) void setSetting(SettingField.MotionRange, next);
  };
  const commitDraft = () => {
    if (draft !== null) commit(parseInt(draft, 10));
  };

  const handleCenter = () => {
    native
      .wheelCommand("resetCenter")
      .then(() => toast.info("Wheel centered."))
      .catch((e: unknown) =>
        toast.error("Centering failed", { description: errorText(e) }),
      );
  };

  return (
    <div className="panel wheel_panel">
      <EditableTitle
        value={name}
        fallback="Steering Wheel"
        classPrefix="wheel"
        onSave={setName}
      />
      <LivePosition />

      <div className="angle_controls">
        <div className="angle_slider_header">
          <span className="angle_label">Maximum Steering Angle</span>
          <Button size="sm" className="center_btn" onClick={handleCenter}>
            Center
          </Button>
          <RecenterBinding />
        </div>

        <div className="angle_slider_row">
          <span className="angle_min">{MIN_ANGLE}</span>
          <div className="slider_wrapper">
            <Slider
              label="Maximum steering angle"
              value={range}
              min={MIN_ANGLE}
              max={MAX_ANGLE}
              hideLabel
              onValueChange={(v) => setDraft(String(v))}
              onValueCommit={commit}
            />
          </div>
          <span className="angle_max">{MAX_ANGLE}</span>
          <input
            type="number"
            className="angle_input_box"
            value={draft ?? range}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => e.key === "Enter" && commitDraft()}
          />
        </div>

        <div className="angle_presets">
          {[360, 540, 720, 900].map((angle) => (
            <button
              key={angle}
              className={`preset_btn ${range === angle ? "active" : ""}`}
              onClick={() => commit(angle)}
            >
              {angle}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
