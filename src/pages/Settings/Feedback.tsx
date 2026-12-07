import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui";
import { errorText } from "@/native";
import { serverPost } from "@/server";

const EMPTY = { name: "", message: "", email: "" };

export const Feedback = () => {
  const [form, setForm] = useState(EMPTY);
  const [isSending, setIsSending] = useState(false);
  const set = (patch: Partial<typeof EMPTY>) =>
    setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setIsSending(true);
    const field = (name: string, value: string) => ({
      name,
      value,
      inline: true,
    });
    try {
      await serverPost("/feedback", {
        embeds: [
          {
            title: "New Bug Report / Feature Request!",
            description: form.message.trim(),
            color: 0x3b82f6,
            author: { name: form.name.trim() || "Anonymous" },
            fields: [
              field("Contact Email", form.email.trim() || "Not provided"),
              field("App Version", `v${__APP_VERSION__}`),
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      });
      toast.success("Feedback sent. Thank you!");
      setForm(EMPTY);
    } catch (e) {
      toast.error("The feedback was not sent", { description: errorText(e) });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form
      className="settings_form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="settings_hint">
        Found a bug or miss something? It goes straight to the developer.
      </p>
      <label>
        What happened, or what would you like?
        <textarea
          rows={6}
          value={form.message}
          onChange={(e) => set({ message: e.target.value })}
        />
      </label>
      <label>
        Your name (optional)
        <input
          type="text"
          value={form.name}
          placeholder="Anonymous"
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <label>
        Email, if you want an answer (optional)
        <input
          type="email"
          value={form.email}
          onChange={(e) => set({ email: e.target.value })}
        />
      </label>
      <Button type="submit" disabled={!form.message.trim() || isSending}>
        {isSending ? "Sending..." : "Send"}
      </Button>
    </form>
  );
};
