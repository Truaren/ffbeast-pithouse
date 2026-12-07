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
}: ButtonProps) => {
  // Zero is a label too, for example a number of likes.
  const hasLabel = Boolean(children) || children === 0;
  return (
    <button
      type={type}
      className={[
        "button_comp",
        variant,
        size !== "md" && size,
        !hasLabel && "icon_only",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={hasLabel ? undefined : props.title}
      {...props}
    >
      {icon && <i className={icon} />}
      {children}
    </button>
  );
};
