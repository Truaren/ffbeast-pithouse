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
}: ToggleSwitchProps) => {
  const toggle = (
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
  );
  // Without its own label, it can be used inside the label of a row.
  return hideLabel ? (
    toggle
  ) : (
    <label className="toggle-wrapper">
      {toggle}
      {label}
    </label>
  );
};
