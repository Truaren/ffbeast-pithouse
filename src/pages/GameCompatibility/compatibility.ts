/** Games, community reports and what they add up to. */
import { serverGet } from "@/server";

export interface Report {
  id: string;
  game: string;
  description: string;
  user: string;
  /** "Licensed" or "Pirated" */
  version: string;
  wheelDetection: string;
  ffbStatus: string;
  /** "No", or "Yes" followed by the instructions */
  tweaksRequired: string;
  devices: string;
}

export type Result = "good" | "issue" | "bad";
export type Status = Result | "tweak" | "none";

export const STATUSES: Status[] = ["good", "tweak", "issue", "bad", "none"];

export const STATUS_NAMES: Record<Status, string> = {
  good: "Works",
  tweak: "Works with tweaks",
  issue: "Has issues",
  bad: "Does not work",
  none: "Not tested",
};

export interface Game {
  id: string;
  name: string;
  image: string;
  status: Status;
  /** Equally many reports came to different results. */
  isSplit: boolean;
  reports: Report[];
  counts: Record<Result, number>;
  /** Devices besides the wheel that were used. */
  devices: string[];
}

export const reportResult = (r: Report): Result =>
  r.wheelDetection !== "Yes" || r.ffbStatus === "No FFB"
    ? "bad"
    : r.ffbStatus === "Has issues"
      ? "issue"
      : "good";

const needsTweaks = (r: Report) => r.tweaksRequired.startsWith("Yes");

/** What the player had to change, or an empty string. */
export const instructions = (r: Report): string =>
  needsTweaks(r) ? r.tweaksRequired.slice("Yes".length).trim() : "";

const normalize = (s: string) => s.toLowerCase().trim();

const text = (v: unknown) => (typeof v === "string" ? v : "");
const records = (data: unknown, key: string): Record<string, unknown>[] => {
  const list = (data as Record<string, unknown> | null)?.[key];
  return Array.isArray(list)
    ? (list as unknown[]).filter(
        (x): x is Record<string, unknown> =>
          typeof x === "object" && x !== null && "id" in x && text(x.id) !== "",
      )
    : [];
};

export function buildGames(gamesData: unknown, reviewsData: unknown): Game[] {
  const reports = records(reviewsData, "reviews").map(
    (r): Report => ({
      id: text(r.id),
      game: text(r.game),
      description: text(r.description),
      user: text(r.user) || "Anonymous",
      version: text(r.version),
      wheelDetection: text(r.wheelDetection),
      ffbStatus: text(r.ffbStatus),
      tweaksRequired: text(r.tweaksRequired),
      devices: text(r.devices),
    }),
  );

  return records(gamesData, "games")
    .filter((g) => text(g.name) !== "")
    .map((g): Game => {
      const name = text(g.name);
      const own = reports
        .filter((r) => normalize(r.game) === normalize(name))
        // IDs grow with time, so this puts the newest first.
        .sort((a, b) => b.id.length - a.id.length || (b.id > a.id ? 1 : -1));
      return {
        id: text(g.id),
        name,
        image: text(g.image),
        reports: own,
        devices: [
          ...new Set(
            own
              .flatMap((r) => r.devices.split(","))
              .map((d) => d.trim())
              .filter((d) => d && d !== "None" && d !== "Unknown"),
          ),
        ],
        ...judge(own),
      };
    })
    .sort(
      (a, b) =>
        Number(a.status === "none") - Number(b.status === "none") ||
        a.name.localeCompare(b.name),
    );
}

function judge(reports: Report[]): Pick<Game, "status" | "isSplit" | "counts"> {
  const counts = { good: 0, issue: 0, bad: 0 };
  for (const r of reports) counts[reportResult(r)]++;
  if (reports.length === 0) return { status: "none", isSplit: false, counts };

  const most = Math.max(...Object.values(counts));
  const winners = (["good", "issue", "bad"] as const).filter(
    (k) => counts[k] === most,
  );
  if (winners.length > 1) return { status: "issue", isSplit: true, counts };

  const tweaked = reports.filter(needsTweaks).length / reports.length >= 0.3;
  return {
    status: winners[0] === "good" && tweaked ? "tweak" : winners[0],
    isSplit: false,
    counts,
  };
}

const CACHE_KEY = "compatibility_v1";
const CACHE_MS = 24 * 60 * 60 * 1000;

interface Cache {
  time: number;
  games: unknown;
  reviews: unknown;
}

export interface GameList {
  games: Game[];
  updatedAt: number;
  isStale: boolean;
}

export function cachedGames(): GameList | null {
  try {
    const stored = localStorage.getItem(CACHE_KEY);
    if (!stored) return null;
    const { time, games, reviews } = JSON.parse(stored) as Cache;
    return {
      games: buildGames(games, reviews),
      updatedAt: time,
      isStale: Date.now() - time > CACHE_MS,
    };
  } catch {
    return null;
  }
}

export async function fetchGames(): Promise<GameList> {
  const [games, reviews] = await Promise.all([
    serverGet("/games"),
    serverGet("/reviews"),
  ]);
  const time = Date.now();
  localStorage.setItem(
    CACHE_KEY,
    JSON.stringify({ time, games, reviews } satisfies Cache),
  );
  return { games: buildGames(games, reviews), updatedAt: time, isStale: false };
}
