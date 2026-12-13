/** Typed access to the Rust backend. Nothing else should call `invoke`. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";

import type {
  PedalChoice,
  PedalConfig,
  PedalLive,
  PedalName,
  PedalStatus,
  ScanDevice,
} from "@/pedals";
import type { DeviceState, SettingWrite, WheelSnapshot } from "@/wheel";

export type WheelCommand = "reboot" | "saveAndReboot" | "dfu" | "resetCenter";

export interface AppSettings {
  minimizeToTray: boolean;
  startWithSystem: boolean;
}

export type DataFile = "profiles" | "preferences";

export interface AppInfo {
  version: string;
  /** Started by the updater of the previous version. */
  justUpdated: boolean;
}

export interface ReleaseAsset {
  name: string;
  size: number;
  url: string;
  digest: string | null;
}

export interface Release {
  version: string;
  notes: string;
  url: string;
  newer: boolean;
  /** From the Preview channel: not released yet. */
  prerelease: boolean;
  /** Absent if the release can only be installed by hand. */
  zip: ReleaseAsset | null;
  /** Why this copy cannot update itself. */
  cannotInstall: string | null;
}

/** A panic of an earlier run. `time` is in seconds since 1970. */
export interface Crash {
  version: string;
  time: number;
  thread: string;
  message: string;
  location: string;
}

export interface Report {
  fields: { name: string; value: string }[];
  text: string;
  fileName: string;
}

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
  /**
   * Sends all controllers as "pedals:scan", or stops it. The device of
   * `definition` has the axes of that definition.
   */
  pedalsScan: (on: boolean, definition: string | null = null) =>
    invoke<void>("pedals_scan", { on, definition }),
  pedalsUseFound: (
    device: string,
    choices: Partial<Record<PedalName, PedalChoice>>,
  ) => invoke<void>("pedals_use_found", { device, choices }),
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

  appInfo: () => invoke<AppInfo>("app_info"),
  openAppFolder: (folder: "data" | "logs") =>
    invoke<void>("open_app_folder", { folder }),
  logUi: (level: "error" | "warn" | "info", message: string) =>
    invoke<void>("log_ui", { level, message }),
  crashPending: () => invoke<Crash | null>("crash_pending"),
  crashDismiss: () => invoke<void>("crash_dismiss"),
  /** `context` is what the UI knows: page, profiles, preferences. */
  reportBuild: (message: string, contact: string, context: unknown) =>
    invoke<Report>("report_build", { message, contact, context }),
  /** Sends the message, and with `attach` the diagnostics, to the developer. */
  reportSend: (
    message: string,
    contact: string,
    context: unknown,
    attach: boolean,
  ) => invoke<void>("report_send", { message, contact, context, attach }),
  /** With `prereleases`, test versions count as updates too. */
  updateCheck: (prereleases: boolean) =>
    invoke<Release>("update_check", { prereleases }),
  /** Resolves only if the update failed; otherwise the app restarts. */
  updateInstall: (asset: ReleaseAsset) =>
    invoke<void>("update_install", { asset }),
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
  "pedals:scan": ScanDevice[];
  /** Executable of the running game that has an auto profile rule. */
  "game:changed": string | null;
  "update:progress": { received: number; total: number };
  "update:installing": null;
}

/** Subscribes to a backend event. Returns a function that unsubscribes. */
export function onNative<E extends keyof Events>(
  event: E,
  handler: (payload: Events[E]) => void,
): () => void {
  const unlisten = listen<Events[E]>(event, (e) => handler(e.payload));
  return () => void unlisten.then((stop) => stop());
}
