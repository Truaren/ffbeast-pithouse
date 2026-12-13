import "@flaticon/flaticon-uicons/css/regular/rounded.css";
import "@flaticon/flaticon-uicons/css/solid/rounded.css";
import "@fontsource-variable/inter";
import "./styles/global.scss";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import {
  hydratePreferences,
  hydrateProfiles,
  initStoreCoordinator,
  useAppPreferencesStore,
  useProfileStore,
} from "./stores";
import { forwardErrorsToLog, logInfo } from "./ui-log";

forwardErrorsToLog();

if (!import.meta.env.DEV) {
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}

async function start() {
  // Stored data first: the default profile must be known when the wheel
  // connects, and nothing may be saved before it was loaded.
  try {
    await Promise.all([hydratePreferences(), hydrateProfiles()]);
  } catch (e) {
    console.error("Failed to load stored data:", e);
  }
  const { preferences } = useAppPreferencesStore.getState();
  const { profiles } = useProfileStore.getState();
  logInfo(
    `stored data: theme ${preferences.theme}, update channel ${preferences.updateChannel ?? "stable"}, ` +
      `${profiles.length} profiles, default ${profiles.find((p) => p.isDefault)?.name ?? "none"}, ` +
      `${preferences.autoProfiles.length} auto profile rules`,
  );
  initStoreCoordinator();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
