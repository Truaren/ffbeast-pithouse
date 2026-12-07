interface RangeInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  size?: "sm" | "md";
  disabled?: boolean;
  /** Called while dragging. */
  onInput: (value: number) => void;
  /** Called when the knob is released or moved with the keyboard. */
  onCommit: (value: number) => void;
}

export const RangeInput = ({
  label,
  value,
  min,
  max,
  step = 1,
  size = "md",
  disabled,
  onInput,
  onCommit,
}: RangeInputProps) => (
  <input
    // React's onChange fires while dragging. The browser's own "change" event
    // is the one that means "done".
    ref={(el) => {
      if (!el) return;
      const commit = () => onCommit(Number(el.value));
      el.addEventListener("change", commit);
      return () => el.removeEventListener("change", commit);
    }}
    type="range"
    className={`range_input ${size}`}
    aria-label={label}
    min={min}
    max={max}
    step={step}
    value={value}
    disabled={disabled}
    onChange={(e) => onInput(Number(e.target.value))}
    style={
      {
        "--fill": max > min ? (value - min) / (max - min) : 0,
      } as React.CSSProperties
    }
  />
);
