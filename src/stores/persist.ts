import { type DataFile, errorText, native } from "@/native";

const SAVE_DELAY_MS = 300;

/** One per file: saves what is waiting for its delay right away. */
const flushers = new Set<() => Promise<void>>();

/** Saves everything now, for example before the app quits to update. */
export const flushWrites = async () => {
  await Promise.all([...flushers].map((flush) => flush()));
};

/**
 * Returns a function that writes a value to disk shortly after the last call,
 * one write at a time.
 */
export function diskWriter<T>(file: DataFile) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: { value: T } | null = null;
  let running = Promise.resolve();

  const flush = () => {
    clearTimeout(timer);
    if (waiting) {
      const { value } = waiting;
      waiting = null;
      running = running
        .then(() => native.saveData(file, value))
        .catch((e: unknown) => {
          console.error(`Failed to save ${file}:`, errorText(e));
        });
    }
    return running;
  };
  flushers.add(flush);

  return (value: T) => {
    clearTimeout(timer);
    waiting = { value };
    timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };
}
