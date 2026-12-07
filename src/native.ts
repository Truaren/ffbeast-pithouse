/** Typed access to the Rust backend. Nothing else should call `invoke`. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";

import type { PedalConfig, PedalLive, PedalStatus } from "@/pedals";
import type { DeviceState, SettingWrite, WheelSnapshot } from "@/wheel";

export type WheelCommand = "reboot" | "saveAndReboot" | "dfu" | "resetCenter";

export interface AppSettings {
  minimizeToTray: boolean;
  startWithSystem: boolean;
}

export type DataFile = "profiles" | "preferences";

/** Backend errors are plain strings. */
export const errorText = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

export const native = {
  wheelSnapshot: () => invoke<WheelSnapshot | null>("wheel_snapshot"),
  wheelWrite: (writes: SettingWrite[]) =>
    invoke<void>("wheel_write", { writes }),
  wheelCommand: (command: WheelCommand) =>
    invoke<void>("wheel_command", { command }),
  wheelActivate: (key: string) => invoke<void>("wheel_activate", { key }),

  pedalsStatus: () => invoke<PedalStatus>("pedals_status"),
  pedalsSetConfig: (config: PedalConfig, save: boolean) =>
    invoke<void>("pedals_set_config", { config, save }),
  pedalsSelect: (id: string) => invoke<void>("pedals_select", { id }),
  pedalsStartRecording: () => invoke<void>("pedals_start_recording"),
  pedalsStopRecording: () => invoke<string | null>("pedals_stop_recording"),
  pedalsReadme: () => invoke<string>("pedals_readme"),

  loadData: (file: DataFile) => invoke<unknown>("load_data", { file }),
  saveData: (file: DataFile, value: unknown) =>
    invoke<void>("save_data", { file, value }),

  getAppSettings: () => invoke<AppSettings>("get_app_settings"),
  setAppSettings: (settings: AppSettings) =>
    invoke<void>("set_app_settings", { settings }),
  setRecenterHotkey: (hotkey: string | null) =>
    invoke<void>("set_recenter_hotkey", { hotkey }),
  watchGames: (executables: string[]) =>
    invoke<void>("watch_games", { executables }),
  pickExecutable: () => invoke<string | null>("pick_executable"),
  exportJson: (name: string, content: string) =>
    invoke<string | null>("export_json", { name, content }),
  openUrl: (url: string) => openUrl(url),
};

interface Events {
  "wheel:connected": WheelSnapshot;
  "wheel:disconnected": null;
  "wheel:state": DeviceState;
  /** Result of the global hotkey: an error message, or null on success. */
  "wheel:recentered": string | null;
  "pedals:connected": null;
  "pedals:disconnected": null;
  "pedals:live": PedalLive;
  /** Executable of the running game that has an auto profile rule. */
  "game:changed": string | null;
}

/** Subscribes to a backend event. Returns a function that unsubscribes. */
export function onNative<E extends keyof Events>(
  event: E,
  handler: (payload: Events[E]) => void,
): () => void {
  const unlisten = listen<Events[E]>(event, (e) => handler(e.payload));
  return () => void unlisten.then((stop) => stop());
}
