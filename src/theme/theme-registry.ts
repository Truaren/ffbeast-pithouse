export interface ThemeDefinition {
  id: string;
  name: string;
  description: string;
}

export const THEMES = [
  /* ======================
     DARK
     ====================== */

  {
    id: "dark",
    name: "Dark",
    description: "High-contrast dark theme with red accent",
  },
  {
    id: "dark-orange",
    name: "Dark Orange",
    description: "Dark theme with orange accent",
  },
  {
    id: "dark-blue",
    name: "Dark Blue",
    description: "Dark theme with blue accent",
  },
  {
    id: "dark-green",
    name: "Dark Green",
    description: "Dark theme with green accent",
  },
  {
    id: "dark-purple",
    name: "Dark Purple",
    description: "Dark theme with purple accent",
  },
  {
    id: "dark-teal",
    name: "Dark Teal",
    description: "Dark theme with teal accent",
  },
  {
    id: "dark-rose",
    name: "Dark Rose",
    description: "Dark theme with rose accent",
  },
  {
    id: "dark-slate",
    name: "Dark Slate",
    description: "Dark theme with slate accent",
  },
  {
    id: "dark-carbon",
    name: "Dark Carbon",
    description: "Minimal dark theme with neutral accent",
  },

  /* ======================
     OLED
     ====================== */

  {
    id: "oled",
    name: "OLED Black",
    description: "True black theme optimized for OLED displays",
  },
  {
    id: "oled-blue",
    name: "OLED Blue",
    description: "True black theme with blue accent",
  },

  /* ======================
     LIGHT
     ====================== */

  {
    id: "light",
    name: "Light",
    description: "Clean light theme with balanced contrast",
  },
  {
    id: "light-warm",
    name: "Light Warm",
    description: "Warm light theme with soft beige tones",
  },

  /* ======================
     SOFT / MUTED LIGHT
     ====================== */

  {
    id: "light-soft",
    name: "Soft Light",
    description: "Low-contrast light theme for long sessions",
  },
  {
    id: "light-muted",
    name: "Muted Light",
    description: "Muted light theme with reduced eye strain",
  },
  {
    id: "light-sage",
    name: "Light Sage",
    description: "Soft light theme with sage accent",
  },
] as const satisfies readonly ThemeDefinition[];

export type Theme = (typeof THEMES)[number]["id"];
