/** Errors of the UI end up in the app log, so a report contains them. */
import { toast } from "sonner";

import { native } from "@/native";

const describe = (value: unknown): string => {
  if (value instanceof Error)
    return value.stack ?? `${value.name}: ${value.message}`;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

/** A step of the user, so a report shows what happened before a problem. */
export const logInfo = (message: string) => {
  native.logUi("info", message).catch(() => undefined);
};

const send = (level: "error" | "warn", parts: unknown[]) => {
  // Logging must never cause another error.
  native.logUi(level, parts.map(describe).join(" ")).catch(() => undefined);
};

export function forwardErrorsToLog() {
  window.addEventListener("error", (e) => {
    const error: unknown = e.error;
    send("error", [
      `${e.message} at ${e.filename}:${e.lineno}:${e.colno}`,
      ...(error ? [error] : []),
    ]);
  });
  window.addEventListener("unhandledrejection", (e) => {
    send("error", ["Unhandled rejection:", e.reason]);
  });
  // Everything the user is told went wrong.
  const shown = toast.error.bind(toast);
  toast.error = ((message, data) => {
    send("warn", ["Shown to the user:", message, data?.description ?? ""]);
    return shown(message, data);
  }) as typeof toast.error;

  logInfo(
    `interface started: window ${window.innerWidth}x${window.innerHeight}, ` +
      `scale ${window.devicePixelRatio}, ${navigator.language}`,
  );

  for (const level of ["error", "warn"] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(...args);
      send(level, args);
    };
  }
}
