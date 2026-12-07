/** A form above the page. Esc closes it. Styles are in `_dialog.scss`. */
export const Dialog = ({
  onClose,
  onSubmit,
  children,
}: {
  onClose: () => void;
  onSubmit: () => void;
  children: React.ReactNode;
}) => (
  <dialog
    className="dialog_comp"
    ref={(el) => {
      if (el && !el.open) el.showModal();
    }}
    onClose={onClose}
    // Esc closes the dialog only, not the page behind it.
    onKeyDown={(e) => e.stopPropagation()}
  >
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  </dialog>
);
