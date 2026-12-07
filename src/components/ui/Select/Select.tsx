interface SelectProps {
  value: number | string;
  options: readonly { value: number | string; label: string }[];
  label: string;
  size?: "sm" | "md";
  className?: string;
  /** Receives the value of the chosen option. */
  onChange: (value: string) => void;
}

export const Select = ({
  value,
  options,
  label,
  size = "md",
  className = "",
  onChange,
}: SelectProps) => (
  <select
    className={`select_comp ${size} ${className}`}
    aria-label={label}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  >
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);
