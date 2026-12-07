import { type DataFile, errorText, native } from "@/native";

const SAVE_DELAY_MS = 300;

/**
 * Returns a function that writes a value to disk shortly after the last call,
 * one write at a time.
 */
export function diskWriter<T>(file: DataFile) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = Promise.resolve();

  return (value: T) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      running = running
        .then(() => native.saveData(file, value))
        .catch((e: unknown) => {
          console.error(`Failed to save ${file}:`, errorText(e));
        });
    }, SAVE_DELAY_MS);
  };
}
