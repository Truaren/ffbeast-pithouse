export interface ToggleSwitchProps {
  label: string;
  /** For switches whose name already stands beside them. */
  hideLabel?: boolean;
  checked: boolean;
  size?: "sm" | "md";
  disabled?: boolean;
  onToggle: (checked: boolean) => void;
}

export const ToggleSwitch = ({
  label,
  hideLabel = false,
  checked,
  size = "md",
  disabled = false,
  onToggle,
}: ToggleSwitchProps) => (
  <label className="toggle-wrapper">
    <button
      type="button"
      role="switch"
      className={`toggle ${size}`}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onToggle(!checked)}
    >
      <span className="knob" />
    </button>
    {!hideLabel && label}
  </label>
);
