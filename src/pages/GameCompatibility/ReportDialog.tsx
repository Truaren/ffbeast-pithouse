import { useState } from "react";
import { toast } from "sonner";

import { Button, Select } from "@/components/ui";
import { errorText } from "@/native";
import { serverPost } from "@/server";

const CHOOSE = { value: "", label: "Choose..." };
const options = (...values: string[]) => [
  CHOOSE,
  ...values.map((value) => ({ value, label: value })),
];
const DEVICES = ["Load Cell Pedals", "Handbrake", "H-Shifter"];

const EMPTY = {
  username: "",
  version: "",
  detected: "",
  ffb: "",
  tweaks: "",
  tweaksText: "",
  description: "",
  devices: [] as string[],
};

export const ReportDialog = ({
  game,
  onClose,
  onSent,
}: {
  game: string;
  onClose: () => void;
  onSent: () => void;
}) => {
  const [form, setForm] = useState(EMPTY);
  const [isSending, setIsSending] = useState(false);
  const set = (patch: Partial<typeof EMPTY>) =>
    setForm((f) => ({ ...f, ...patch }));

  // Without a detected wheel there is nothing to say about its forces.
  const ffb = form.detected === "No" ? "No FFB" : form.ffb;
  const isComplete =
    form.version &&
    form.detected &&
    ffb &&
    form.tweaks &&
    form.description.trim() &&
    (form.tweaks === "No" || form.tweaksText.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    try {
      const field = (name: string, value: string, inline = true) => ({
        name,
        value,
        inline,
      });
      await serverPost("/reviews", {
        embeds: [
          {
            title: game,
            description: form.description.trim(),
            color: form.detected === "Yes" ? 0x00ff00 : 0xff0000,
            author: { name: form.username.trim() || "Anonymous" },
            fields: [
              field("Game Version", form.version),
              field("Wheel Detection", form.detected),
              field("FFB Status", ffb),
              field(
                "Tweaks Required",
                form.tweaks === "Yes" ? `Yes\n${form.tweaksText.trim()}` : "No",
                false,
              ),
              field("Used Devices", form.devices.join(", ") || "None", false),
            ],
          },
        ],
      });
      toast.success("Report sent. Thank you!");
      onSent();
    } catch (error) {
      toast.error("The report was not sent", {
        description: errorText(error),
      });
      setIsSending(false);
    }
  };

  return (
    <dialog
      className="compat_dialog"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={onClose}
      // Esc closes the dialog only, not the page behind it.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form onSubmit={(e) => void handleSubmit(e)}>
        <h2>{game}: report your result</h2>

        <div className="compat_row">
          <span>Does the game detect your wheel?</span>
          <Select
            label="Does the game detect your wheel?"
            value={form.detected}
            options={options("Yes", "No")}
            onChange={(detected) => set({ detected })}
          />
        </div>
        {form.detected !== "No" && (
          <div className="compat_row">
            <span>Force feedback</span>
            <Select
              label="Force feedback"
              value={form.ffb}
              options={options("Works correctly", "Has issues", "No FFB")}
              onChange={(value) => set({ ffb: value })}
            />
          </div>
        )}
        <div className="compat_row">
          <span>Did you have to change something?</span>
          <Select
            label="Did you have to change something?"
            value={form.tweaks}
            options={options("Yes", "No")}
            onChange={(tweaks) => set({ tweaks })}
          />
        </div>
        {form.tweaks === "Yes" && (
          <label>
            What has to be changed?
            <textarea
              rows={4}
              value={form.tweaksText}
              onChange={(e) => set({ tweaksText: e.target.value })}
              placeholder="File names, values and menu settings, step by step"
            />
          </label>
        )}
        <label>
          How does it feel?
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </label>
        <div className="compat_row">
          <span>Your copy of the game</span>
          <Select
            label="Your copy of the game"
            value={form.version}
            options={[
              CHOOSE,
              { value: "Licensed", label: "Licensed (Steam, Epic, ...)" },
              { value: "Pirated", label: "Repack" },
            ]}
            onChange={(version) => set({ version })}
          />
        </div>
        <fieldset>
          <legend>Other devices you used</legend>
          {DEVICES.map((d) => (
            <label key={d} className="compat_check">
              <input
                type="checkbox"
                checked={form.devices.includes(d)}
                onChange={(e) =>
                  set({
                    devices: e.target.checked
                      ? [...form.devices, d]
                      : form.devices.filter((x) => x !== d),
                  })
                }
              />
              {d}
            </label>
          ))}
        </fieldset>
        <label>
          Your name (optional)
          <input
            type="text"
            value={form.username}
            onChange={(e) => set({ username: e.target.value })}
            placeholder="Anonymous"
          />
        </label>

        <footer>
          <span>The report is public.</span>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!isComplete || isSending}>
            {isSending ? "Sending..." : "Send report"}
          </Button>
        </footer>
      </form>
    </dialog>
  );
};
