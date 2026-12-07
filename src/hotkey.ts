const MODIFIERS = ["Control", "Alt", "Shift", "Meta"];

/**
 * Turns a key press into a global hotkey name. Returns null while only
 * modifiers are held. Throws for keys that would become unusable for typing,
 * because a global hotkey takes the key away from every other program.
 */
export function hotkeyFromEvent(
  e: Pick<
    KeyboardEvent,
    "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
  >,
): string | null {
  if (MODIFIERS.includes(e.key)) return null;
  const safeAlone = /^(F\d+|Numpad\w+|Pause|ScrollLock|Insert)$/.test(e.code);
  if (!safeAlone && !e.ctrlKey && !e.altKey)
    throw new Error("Combine this key with Ctrl or Alt, or use F1 to F24.");
  return [
    e.ctrlKey && "CommandOrControl",
    e.metaKey && "Super",
    e.altKey && "Alt",
    e.shiftKey && "Shift",
    e.code,
  ]
    .filter(Boolean)
    .join("+");
}

/** "CommandOrControl+Alt+KeyC" → "Ctrl+Alt+C" */
export const hotkeyLabel = (hotkey: string): string =>
  hotkey
    .replace("CommandOrControl", "Ctrl")
    .replace(/\b(?:Key|Digit)(\w)$/, "$1");
