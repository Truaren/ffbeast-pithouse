interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** `primary` for the one action a view is for, `ghost` for bare icons. */
  variant?: "primary" | "tonal" | "secondary" | "ghost" | "danger";
  size?: "xs" | "sm" | "md";
  /** Icon class. Without children, set `title` to name the button. */
  icon?: string;
}

export const Button = ({
  variant = "primary",
  size = "md",
  icon,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) => (
  <button
    type={type}
    className={[
      "button_comp",
      variant,
      size !== "md" && size,
      !children && "icon_only",
      className,
    ]
      .filter(Boolean)
      .join(" ")}
    aria-label={children ? undefined : props.title}
    {...props}
  >
    {icon && <i className={icon} />}
    {children}
  </button>
);
