import { ToggleSwitch } from "@/components/ui";

const Text = ({ title, note }: { title: string; note?: string }) => (
  <span className="settings_text">
    <b>{title}</b>
    {note && <small>{note}</small>}
  </span>
);

export const Group = ({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) => (
  <section className="settings_group">
    {title && <h2>{title}</h2>}
    <div>{children}</div>
  </section>
);

export const Row = ({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: React.ReactNode;
}) => (
  <div className="settings_row">
    <Text title={title} note={note} />
    {children}
  </div>
);

/** The whole row can be clicked. */
export const SwitchRow = ({
  title,
  note,
  checked,
  onToggle,
}: {
  title: string;
  note: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}) => (
  <label className="settings_row clickable">
    <Text title={title} note={note} />
    <ToggleSwitch
      label={title}
      hideLabel
      checked={checked}
      onToggle={onToggle}
    />
  </label>
);
