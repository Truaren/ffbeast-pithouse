import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/Button/Button";
import {
  findMovedAxis,
  type GamepadState,
  useGamepads,
} from "@/hooks/use-gamepads";
import { useAppPreferencesStore } from "@/stores";

import { EditableTitle, ImageUpload } from "./shared";

const PEDALS = ["Throttle", "Brake", "Clutch"] as const;
type Pedal = (typeof PEDALS)[number];

export const PedalsPanel = () => {
  const pads = useGamepads();
  const {
    preferences,
    setName,
    setImage,
    setDeviceId,
    setBinding,
    toggleVisibility,
    toggleInversion,
  } = useAppPreferencesStore(
    useShallow((s) => ({
      preferences: s.preferences,
      setName: s.setPedalName,
      setImage: s.setPedalImage,
      setDeviceId: s.setPedalDeviceId,
      setBinding: s.setPedalBinding,
      toggleVisibility: s.togglePedalVisibility,
      toggleInversion: s.togglePedalInversion,
    })),
  );
  const { pedalDeviceId, pedalImageUrl, hiddenPedals, invertedPedals } =
    preferences;

  const [binding, setBindingState] = useState<{
    pedal: Pedal;
    baseline: GamepadState[];
  } | null>(null);

  useEffect(() => {
    if (!binding) return;
    // Controllers may show up only after their first input.
    const added = pads.filter(
      (p) => !binding.baseline.some((b) => b.index === p.index),
    );
    if (added.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to the controller
      setBindingState({
        ...binding,
        baseline: [...binding.baseline, ...added],
      });
      return;
    }
    const moved = findMovedAxis(binding.baseline, pads);
    if (!moved) return;
    setDeviceId(moved.id);
    setBinding(binding.pedal, moved.axis);
    toast.success(`${binding.pedal} bound to axis ${moved.axis}`);
    setBindingState(null);
  }, [binding, pads, setBinding, setDeviceId]);

  const pad = pads.find((p) =>
    pedalDeviceId
      ? p.id === pedalDeviceId
      : p.id.toLowerCase().includes("feel vr"),
  );

  const travel = (pedal: Pedal) => {
    const raw = pad?.axes[preferences.pedalBindings[pedal]];
    if (raw === undefined) return 0;
    const percent = Math.max(0, Math.min(100, (raw + 1) * 50));
    return invertedPedals.includes(pedal) ? 100 - percent : percent;
  };

  return (
    <div className="panel pedals_panel">
      <EditableTitle
        value={preferences.pedalName}
        fallback="Pedals"
        classPrefix="pedal"
        onSave={setName}
      />

      <div className="pedals_content">
        <div className="pedals_image_container">
          <div className="pedals_image_placeholder">
            {pedalImageUrl ? (
              <img src={pedalImageUrl} alt="Pedals" className="pedal_img" />
            ) : (
              <i className="icon fi fi-sr-box-open pedal_icon_placeholder" />
            )}
            <ImageUpload onPick={setImage} />
          </div>
          <div className="pedal_status_text">
            <span className={`status ${pad ? "connected" : "disconnected"}`}>
              <i className="icon fi fi-sr-bullet" />{" "}
              {pad ? "Connected" : pedalDeviceId ? "Disconnected" : "Not Bound"}
            </span>
          </div>
        </div>

        <div className="pedals_sliders">
          {PEDALS.map((pedal) => {
            const isHidden = hiddenPedals.includes(pedal);
            const isBinding = binding?.pedal === pedal;
            const percent = travel(pedal);

            return (
              <div
                key={pedal}
                className={`pedal_row ${isHidden ? "hidden_pedal" : ""}`}
              >
                <div className="pedal_label_container">
                  <span className="pedal_label">
                    {pedal}
                    {pad && !isHidden && ` (${Math.round(percent)}%)`}
                  </span>
                  <div className="pedal_actions">
                    {!isHidden && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleInversion(pedal)}
                        title="Invert Pedal Input"
                        icon={`icon fi fi-rr-arrows-${invertedPedals.includes(pedal) ? "repeat" : "h"}`}
                      />
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => toggleVisibility(pedal)}
                      title={isHidden ? "Show Pedal" : "Hide Pedal"}
                      icon={`icon fi fi-rr-eye${isHidden ? "-crossed" : ""}`}
                    />
                  </div>
                </div>

                {!isHidden && (
                  <div className="pedal_control">
                    {isBinding ? (
                      <div
                        className="binding_message"
                        onClick={() => setBindingState(null)}
                      >
                        Press pedal or click to cancel...
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() =>
                            setBindingState({ pedal, baseline: pads })
                          }
                        >
                          Bind
                        </Button>
                        <div
                          className={`progress_track ${pad ? "" : "disabled"}`}
                        >
                          <div
                            className="progress_fill"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
