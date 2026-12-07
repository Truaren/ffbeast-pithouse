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

import type { IconName } from "@/components/ui";

export interface RouteConfig {
  path: string;
  title: string;
  icon: IconName;
  component: ComponentType;
}

/** Opened with the profile in the top bar, so it is not in the sidebar. */
export const PROFILES_PATH = "/profiles";

export const ROUTES: Record<string, RouteConfig> = {
  dashboard: {
    path: "/",
    title: "Dashboard",
    icon: "dashboard",
    component: Dashboard,
  },
  base: {
    path: "/base",
    title: "Base Settings",
    icon: "base",
    component: BasePage,
  },
  pedals: {
    path: "/pedals",
    title: "Pedals",
    icon: "pedals",
    component: Pedals,
  },
  compatibility: {
    path: "/compatibility",
    title: "Compatibility",
    icon: "compatibility",
    component: GameCompatibility,
  },
  effects: {
    path: "/effects",
    title: "Force Effects",
    icon: "effects",
    component: EffectSettings,
  },
  monitoring: {
    path: "/monitoring",
    title: "Live Monitoring",
    icon: "monitoring",
    component: Monitoring,
  },
  protocol: {
    path: "/protocol",
    title: "SPI Protocol",
    icon: "protocol",
    component: Protocol,
  },
  pins: {
    path: "/pins",
    title: "Pin Mapping",
    icon: "pins",
    component: Pins,
  },
  buttons: {
    path: "/buttons",
    title: "Button Mapper",
    icon: "buttons",
    component: Buttons,
  },
  axes: {
    path: "/axes",
    title: "Axis Setup",
    icon: "axes",
    component: Axes,
  },
  autoProfiles: {
    path: "/autoprofiles",
    title: "Auto Profiles",
    icon: "autoProfiles",
    component: AutoProfiles,
  },
  settings: {
    path: "/settings",
    title: "App Settings",
    icon: "settings",
    component: Settings,
  },
} as const;
