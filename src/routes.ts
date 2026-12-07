import {
  AutoProfiles,
  Axes,
  BasePage,
  Buttons,
  Dashboard,
  EffectSettings,
  GameCompatibility,
  Monitoring,
  Pedals,
  Pins,
  Protocol,
  Settings,
} from "@pages";
import type { ComponentType } from "react";

export interface RouteConfig {
  path: string;
  title: string;
  icon?: string;
  component: ComponentType;
}

/** Opened with the profile in the top bar, so it is not in the sidebar. */
export const PROFILES_PATH = "/profiles";

export const ROUTES: Record<string, RouteConfig> = {
  dashboard: {
    path: "/",
    title: "Dashboard",
    icon: "icon fi fi-sr-apps",
    component: Dashboard,
  },
  base: {
    path: "/base",
    title: "Base Settings",
    icon: "icon fi fi-sr-settings-sliders",
    component: BasePage,
  },
  pedals: {
    path: "/pedals",
    title: "Pedals",
    icon: "icon fi fi-sr-tachometer-fast",
    component: Pedals,
  },
  compatibility: {
    path: "/compatibility",
    title: "Compatibility",
    icon: "icon fi fi-sr-shield-check",
    component: GameCompatibility,
  },
  effects: {
    path: "/effects",
    title: "Force Effects",
    icon: "icon fi fi-sr-swatchbook",
    component: EffectSettings,
  },
  monitoring: {
    path: "/monitoring",
    title: "Live Monitoring",
    icon: "icon fi fi-sr-chart-histogram",
    component: Monitoring,
  },
  protocol: {
    path: "/protocol",
    title: "SPI Protocol",
    icon: "icon fi fi-sr-interrogation",
    component: Protocol,
  },
  pins: {
    path: "/pins",
    title: "Pin Mapping",
    icon: "icon fi fi-sr-link",
    component: Pins,
  },
  buttons: {
    path: "/buttons",
    title: "Button Mapper",
    icon: "icon fi fi-sr-keyboard",
    component: Buttons,
  },
  axes: {
    path: "/axes",
    title: "Axis Setup",
    icon: "icon fi fi-sr-arrows-repeat",
    component: Axes,
  },
  autoProfiles: {
    path: "/autoprofiles",
    title: "Auto Profiles",
    icon: "icon fi fi-sr-sparkles",
    component: AutoProfiles,
  },
  settings: {
    path: "/settings",
    title: "App Settings",
    icon: "icon fi fi-sr-settings",
    component: Settings,
  },
} as const;
