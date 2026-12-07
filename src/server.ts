/** The community server: presets, game reviews and feedback. */
import { parseProfile } from "@/stores";
import type { Profile } from "@/types";
import { getClientId } from "@/utils/utils";
import { FIELD_LOCATION, PRO_FIELDS } from "@/wheel";

const BASE_URL = "https://summer-snowflake-b8f7.trueaaren.workers.dev";

export async function serverGet(path: string): Promise<unknown> {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res.json();
}

export async function serverPost(
  path: string,
  body: unknown,
): Promise<Response> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res;
}

export interface CommunityPreset extends Profile {
  author: string;
  description: string;
  likes: number;
  installs: number;
  hasLiked: boolean;
  /** Only what the author filled in. */
  rig: { psu?: string; motor?: string; windings?: string };
}

const text = (v: unknown) =>
  typeof v === "string" && v.trim() !== "" && v !== "?" ? v : undefined;
const count = (v: unknown) => (typeof v === "number" ? v : 0);

/** Anyone can publish presets, so entries that make no sense are dropped. */
export function parsePresets(data: unknown): CommunityPreset[] {
  const list = (data as { presets?: unknown } | null)?.presets;
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry: unknown) => {
    const p = (entry ?? {}) as Record<string, unknown>;
    const profile = parseProfile(p.profileData);
    if (!profile || typeof p.id !== "string") return [];
    const specs = (p.hwSpecs ?? {}) as Record<string, unknown>;
    return [
      {
        ...profile,
        id: p.id,
        name: text(p.name) ?? profile.name,
        author: text(p.author) ?? "Community",
        description: text(p.description) ?? "",
        likes: count(p.likes),
        installs: count(p.installs),
        hasLiked: p.hasLiked === true,
        rig: {
          psu: text(specs.psu),
          motor: text(specs.motor),
          windings: text(specs.windings),
        },
      },
    ];
  });
}

export const fetchPresets = async () =>
  parsePresets(await serverGet(`/presets?clientId=${getClientId()}`));

export const recordInstall = (id: string) =>
  serverPost("/install", { messageId: id, clientId: getClientId() });

/** Returns the new number of likes, if the server tells it. */
export async function likePreset(id: string): Promise<number | undefined> {
  const res = await serverPost("/like", {
    messageId: id,
    clientId: getClientId(),
  });
  const data = (await res.json()) as { stats?: { likes?: number } };
  return data.stats?.likes;
}

/** Sends only the settings, no images, pedal bindings or other preferences. */
export async function publishPreset(
  { name, deviceSettings }: Profile,
  game: string,
  isPro: boolean,
  details: {
    username: string;
    psuVolts: string;
    psuAmps: string;
    motorSize: string;
    windings: string;
    description: string;
  },
) {
  const settings = structuredClone(deviceSettings);
  // Without a license, the wheel does not use these values.
  if (!isPro)
    for (const field of PRO_FIELDS) {
      const { scope, key } = FIELD_LOCATION[field];
      delete (settings[scope] as unknown as Record<string, unknown>)[key];
    }
  await serverPost("/publish", {
    ...details,
    profileData: {
      name,
      deviceSettings: settings,
      // The server and older versions expect the game here.
      appPreferences: { isPro, wheelName: game },
    },
  });
}

export const matchesSearch = (p: CommunityPreset, search: string) => {
  const needle = search.trim().toLowerCase();
  return [p.name, p.author, p.appPreferences.wheelName ?? ""].some((s) =>
    s.toLowerCase().includes(needle),
  );
};
