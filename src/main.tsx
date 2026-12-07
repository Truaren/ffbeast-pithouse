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
} from "./stores";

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
  initStoreCoordinator();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
