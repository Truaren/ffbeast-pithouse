import { useState } from "react";
import { toast } from "sonner";

import { errorText } from "@/native";

/** A panel title that turns into an input when clicked. */
export const EditableTitle = ({
  value,
  fallback,
  classPrefix,
  onSave,
}: {
  value: string;
  fallback: string;
  classPrefix: "wheel" | "base" | "pedal";
  onSave: (name: string) => void;
}) => {
  /** The text being edited, or null. */
  const [draft, setDraft] = useState<string | null>(null);
  const name = value.trim() || fallback;

  const save = () => {
    if (draft?.trim()) onSave(draft.trim());
    setDraft(null);
  };

  return (
    <div className="panel_header">
      {draft !== null ? (
        <input
          className={`${classPrefix}_name_input`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setDraft(null);
          }}
          autoFocus
        />
      ) : (
        <h2
          className={`${classPrefix}_name_display`}
          title="Click to rename"
          onClick={() => setDraft(name)}
        >
          {name}
        </h2>
      )}
    </div>
  );
};

/** Overlay on a picture that lets the user replace it. */
export const ImageUpload = ({
  onPick,
}: {
  onPick: (file: File) => Promise<void>;
}) => {
  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await onPick(file);
      toast.success("Image updated.");
    } catch (error) {
      toast.error("Failed to update the image", {
        description: errorText(error),
      });
    }
    // Lets the same file be picked again.
    input.value = "";
  };

  return (
    <label className="upload_overlay">
      <i className="icon fi fi-rr-shuffle" />
      <input
        type="file"
        accept="image/*"
        onChange={(e) => void handleChange(e)}
      />
    </label>
  );
};
