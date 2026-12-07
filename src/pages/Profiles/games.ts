/** Which game a profile is for, and its cover. */
import { useEffect, useState } from "react";

import {
  cachedGames,
  fetchGames,
} from "@/pages/GameCompatibility/compatibility";
import type { Profile } from "@/types";

const normalize = (name: string) => name.trim().toLowerCase();

/** Games with presets that the list of the server lacks. */
const MORE_GAMES = [
  {
    name: "Euro Truck Simulator 2",
    image:
      "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/227300/header.jpg",
  },
];

/** Placeholders that old versions published instead of a game. */
const NO_GAMES = ["", "generic", "test profile"];

export class GameCovers {
  readonly names: string[];
  private readonly images: Map<string, string>;

  constructor(list: { name: string; image: string }[]) {
    this.images = new Map(
      [...MORE_GAMES, ...list].map((g) => [normalize(g.name), g.image]),
    );
    const known = new Set(list.map((g) => normalize(g.name)));
    this.names = [
      ...list,
      ...MORE_GAMES.filter((g) => !known.has(normalize(g.name))),
    ]
      .map((g) => g.name)
      .sort((a, b) => a.localeCompare(b));
  }

  image(game: string): string | undefined {
    return this.images.get(normalize(game));
  }

  /** An empty string means any game. */
  ofProfile({ game, appPreferences }: Profile): string {
    if (game !== undefined) return game;
    // Up to 4.2.0, installing a preset stored its game as the wheel name.
    const name = appPreferences.wheelName ?? "";
    return this.images.has(normalize(name)) ? name : "";
  }

  ofPreset({ appPreferences }: Pick<Profile, "appPreferences">): string {
    const name = (appPreferences.wheelName ?? "").trim();
    return NO_GAMES.includes(normalize(name)) ? "" : name;
  }
}

/** Uses the stored list at once and refreshes it if it is old. */
export function useGameCovers(): GameCovers {
  const [covers, setCovers] = useState(
    () => new GameCovers(cachedGames()?.games ?? []),
  );
  useEffect(() => {
    if (cachedGames()?.isStale === false) return;
    let isCurrent = true;
    fetchGames()
      .then((list) => isCurrent && setCovers(new GameCovers(list.games)))
      .catch((e: unknown) => console.error("Failed to load the games:", e));
    return () => {
      isCurrent = false;
    };
  }, []);
  return covers;
}
