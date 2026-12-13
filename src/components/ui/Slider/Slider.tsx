import "./style.scss";

import {
  Button,
  InfoPanel,
  type InfoPanelProps,
  RangeInput,
} from "@components/ui";
import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useAppPreferencesStore } from "@/stores";

export interface SliderProps {
  isPro?: boolean;
  label: string;
  /** Only the slider, for places that show name and value themselves. */
  hideLabel?: boolean;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  infoPanelProps?: InfoPanelProps;
  onValueChange?: (value: number) => void;
  onValueCommit: (value: number) => void;
}

export const Slider = ({
  isPro = false,
  label,
  hideLabel = false,
  value,
  min = 0,
  max = 100,
  step = 1,
  infoPanelProps,
  onValueChange,
  onValueCommit,
}: SliderProps) => {
  /** Value under the finger while dragging, or null. */
  const [dragged, setDragged] = useState<number | null>(null);
  /** Text being typed, not checked until it is committed. */
  const [draft, setDraft] = useState<string | null>(null);
  const isLocked = useAppPreferencesStore((s) => isPro && !s.preferences.isPro);
  const id = useId();
  const navigate = useNavigate();

  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const shown = dragged ?? clamp(value);

  const commit = (v: number) => {
    const next = clamp(Math.round((v - min) / step) * step + min);
    setDragged(null);
    if (next !== value) onValueCommit(next);
  };

  const commitDraft = () => {
    if (draft?.trim() && Number.isFinite(Number(draft))) commit(Number(draft));
    setDraft(null);
  };

  const range = (
    <RangeInput
      label={label}
      value={shown}
      min={min}
      max={max}
      step={step}
      disabled={isLocked}
      onInput={(v) => {
        setDragged(v);
        onValueChange?.(v);
      }}
      onCommit={commit}
    />
  );
  if (hideLabel) return range;

  return (
    <div
      className={`setting_option ${isLocked ? "locked" : ""}`}
      title={isLocked ? "Needs a PRO license" : undefined}
    >
      <div className="option_title">
        <span className="option_label">
          {label}
          {isPro && <i className="badge pro">PRO</i>}
          {isLocked && (
            <button
              type="button"
              className="get_pro"
              onClick={() =>
                void navigate("/settings", { state: { tab: "license" } })
              }
            >
              Get PRO →
            </button>
          )}
        </span>
        <div className="value_controls">
          <Button
            variant="secondary"
            size="sm"
            icon="fi fi-rr-minus"
            title={`Decrease ${label}`}
            disabled={isLocked || value <= min}
            onClick={() => commit(value - step)}
          />
          <input
            type="number"
            className="value_input"
            aria-label={label}
            value={draft ?? shown}
            min={min}
            max={max}
            step={step}
            disabled={isLocked}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitDraft();
              if (e.key === "Escape") setDraft(null);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            icon="fi fi-rr-plus"
            title={`Increase ${label}`}
            disabled={isLocked || value >= max}
            onClick={() => commit(value + step)}
          />
          {infoPanelProps && (
            <Button
              variant="ghost"
              size="sm"
              icon="icon fi fi-rr-info"
              title={`About ${label}`}
              popoverTarget={id}
              style={
                { anchorName: `--${CSS.escape(id)}` } as React.CSSProperties
              }
            />
          )}
        </div>
      </div>

      <div className="range_row">
        <span>{min}</span>
        {range}
        <span>{max}</span>
      </div>

      {infoPanelProps && (
        <div
          id={id}
          popover="auto"
          className="info_popup"
          style={
            { positionAnchor: `--${CSS.escape(id)}` } as React.CSSProperties
          }
        >
          <InfoPanel {...infoPanelProps} />
        </div>
      )}
    </div>
  );
};
