import "./style.scss";

import { useState } from "react";
import { toast } from "sonner";

import { Button, Dialog } from "@/components/ui";
import { errorText, native } from "@/native";

import { reportContext } from "./context";
import { useReportStore } from "./report-store";

const when = (secs: number) =>
  new Date(secs * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

/** Sends a problem report with the log to the developer's Discord channel. */
export const ReportDialog = () => {
  const { isOpen, crash, message: initial, close } = useReportStore();
  if (!isOpen) return null;
  // A new key per opening starts with a fresh form.
  return (
    <ReportForm
      key={`${crash?.time ?? 0}-${initial}`}
      crash={crash}
      initial={initial}
      close={close}
    />
  );
};

const ReportForm = ({
  crash,
  initial,
  close,
}: {
  crash: ReturnType<typeof useReportStore.getState>["crash"];
  initial: string;
  close: () => void;
}) => {
  const [message, setMessage] = useState(initial);
  const [contact, setContact] = useState("");
  const [attach, setAttach] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const canSend = !isSending && (message.trim() !== "" || crash !== null);

  const showPreview = async () => {
    setPreview("Collecting...");
    try {
      const report = await native.reportBuild(
        message,
        contact,
        reportContext(),
      );
      setPreview(report.text);
    } catch (e) {
      setPreview(`Cannot collect the report: ${errorText(e)}`);
    }
  };

  const send = async () => {
    setIsSending(true);
    try {
      await native.reportSend(message, contact, reportContext(), attach);
      toast.success("Report sent. Thank you!", {
        description: contact.trim()
          ? "The developer can answer you."
          : undefined,
      });
      close();
    } catch (e) {
      toast.error("The report was not sent", { description: errorText(e) });
      setIsSending(false);
    }
  };

  // Closing a crash report means: do not ask again for this crash.
  const cancel = () => {
    if (crash) void native.crashDismiss().catch(() => undefined);
    close();
  };

  return (
    <Dialog
      onClose={cancel}
      onSubmit={() => void send()}
      className="report_dialog"
    >
      <h2>{crash ? "Pit House closed unexpectedly" : "Send a report"}</h2>
      {crash ? (
        <p className="report_note">
          Version {crash.version} stopped because of an error on{" "}
          {when(crash.time)}. Sending a report with what you did just before
          helps to fix it.
        </p>
      ) : (
        <p className="report_note">
          Something does not work, or works differently than you expect? The
          report goes straight to the developer.
        </p>
      )}

      <label>
        What happened, and what did you do just before?
        <textarea
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="For example: the wheel disconnects when I save a profile"
          autoFocus
        />
      </label>
      <label>
        Discord name or email, if you want an answer (optional)
        <input
          type="text"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          maxLength={200}
        />
      </label>
      <label className="dialog_check">
        <input
          type="checkbox"
          checked={attach}
          onChange={(e) => setAttach(e.target.checked)}
        />
        Attach diagnostics: system, wheel and pedal settings, the app log
      </label>

      {attach && (
        <details
          className="report_preview"
          onToggle={(e) => {
            if (e.currentTarget.open && preview === null) void showPreview();
          }}
        >
          <summary>Show what is sent</summary>
          <pre tabIndex={0}>{preview ?? ""}</pre>
          <p>
            Your user folder is replaced by ~. Pictures and profiles themselves
            are not sent.
          </p>
        </details>
      )}

      <footer>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            void native.openAppFolder("logs").catch((e: unknown) =>
              toast.error("Cannot open the folder", {
                description: errorText(e),
              }),
            )
          }
        >
          Open log folder
        </Button>
        <span />
        <Button variant="secondary" onClick={cancel}>
          {crash ? "Don't send" : "Cancel"}
        </Button>
        <Button type="submit" disabled={!canSend}>
          {isSending ? "Sending..." : "Send report"}
        </Button>
      </footer>
    </Dialog>
  );
};
