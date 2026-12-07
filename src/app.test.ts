import { describe, expect, it } from "vitest";

import { DEFAULT_DEVICE_SETTINGS } from "@/config";
import { findMovedAxis } from "@/hooks/use-gamepads";
import { hotkeyFromEvent, hotkeyLabel } from "@/hotkey";
import {
  buildGames,
  instructions,
} from "@/pages/GameCompatibility/compatibility";
import { withDeadzones } from "@/pedals";
import { matchesSearch, parsePresets } from "@/server";
import { parsePreferences } from "@/stores/use-app-preferences-store";
import {
  adoptPreset,
  applyWrites,
  type DeviceSettings,
  matchesProfile,
  profileWrites,
  SettingField,
} from "@/wheel";

const rig: DeviceSettings = {
  ...DEFAULT_DEVICE_SETTINGS,
  hardware: {
    ...DEFAULT_DEVICE_SETTINGS.hardware,
    polePairs: 7,
    forceDirection: 1,
    powerLimit: 30,
  },
};
const profile: DeviceSettings = {
  ...DEFAULT_DEVICE_SETTINGS,
  effects: { ...DEFAULT_DEVICE_SETTINGS.effects, motionRange: 540 },
  hardware: { ...DEFAULT_DEVICE_SETTINGS.hardware, powerLimit: 90 },
};

describe("profiles", () => {
  it("never change the rig", () => {
    const result = applyWrites(rig, profileWrites(profile));
    expect(result.effects.motionRange).toBe(540);
    expect(result.hardware).toEqual({ ...rig.hardware, powerLimit: 90 });
    expect(result.gpio).toEqual(rig.gpio);
    expect(matchesProfile(result, profile)).toBe(true);
    expect(matchesProfile(rig, profile)).toBe(false);
  });

  it("skip values that 4.2.0 stored in the wrong field", () => {
    const broken = {
      ...profile,
      hardware: { ...profile.hardware, positionSmoothing: 900 },
    };
    const fields = profileWrites(broken).map((w) => w.field);
    expect(fields).not.toContain(SettingField.PositionSmoothing);
    expect(fields).toContain(SettingField.MotionRange);
  });

  it("from others keep the own power limit and PRO settings", () => {
    const preset = {
      effects: { motionRange: 720, softStopRange: 33 },
      hardware: { powerLimit: 100 },
    };
    const free = adoptPreset(rig, preset, false);
    expect(free.effects.motionRange).toBe(720);
    expect(free.effects.softStopRange).toBe(rig.effects.softStopRange);
    expect(free.hardware.powerLimit).toBe(30);
    expect(adoptPreset(rig, preset, true).effects.softStopRange).toBe(33);
  });
});

it("dead zones respect inverted pedals", () => {
  const range = { min: 0, max: 1000 };
  const dz = { min: 10, max: 5 };
  expect(withDeadzones(range, dz, false)).toEqual({ min: 100, max: 950 });
  expect(withDeadzones(range, dz, true)).toEqual({ min: 50, max: 900 });
});

it("hotkeys need a modifier unless the key is not for typing", () => {
  const key = (code: string, mods = {}) => ({
    key: code,
    code,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...mods,
  });
  expect(hotkeyFromEvent(key("F9"))).toBe("F9");
  expect(() => hotkeyFromEvent(key("KeyC"))).toThrow();
  const combo = hotkeyFromEvent(key("KeyC", { ctrlKey: true, altKey: true }));
  expect(combo).toBe("CommandOrControl+Alt+KeyC");
  expect(hotkeyLabel(combo!)).toBe("Ctrl+Alt+C");
});

it("preferences of 4.2.0 are completed and lose the old image path", () => {
  const p = parsePreferences({
    theme: "dark",
    wheelImageUrl: "./assets/default_wheel-DME3uw7S.png",
    baseImageUrl: "data:image/png;base64,AA",
  });
  expect(p.wheelImageUrl).toBe("");
  expect(p.baseImageUrl).toBe("data:image/png;base64,AA");
  expect(p.autoProfiles).toEqual([]);
  expect(p.performance.safeMode).toBe(false);
});

describe("community presets", () => {
  const valid = {
    id: "1",
    name: "GT3",
    author: "Ann",
    hwSpecs: { psu: "?", motor: "10 inch" },
    profileData: {
      name: "x",
      deviceSettings: { effects: { motionRange: 540 }, hardware: {} },
      appPreferences: { wheelName: "iRacing" },
    },
  };

  it("drop broken entries and do not invent a rig", () => {
    const presets = parsePresets({
      presets: [valid, null, { id: "2" }, { id: "3", profileData: {} }],
    });
    expect(presets.map((p) => p.id)).toEqual(["1"]);
    expect(presets[0].rig).toEqual({ motor: "10 inch" });
    expect(parsePresets("nonsense")).toEqual([]);
  });

  it("can be found by name, author and game", () => {
    const [preset] = parsePresets({ presets: [valid] });
    for (const s of ["gt3", "ann", "iracing", ""])
      expect(matchesSearch(preset, s)).toBe(true);
    expect(matchesSearch(preset, "rally")).toBe(false);
  });
});

it("binding finds the axis that moved", () => {
  const pad = (axes: number[]) => [{ index: 0, id: "p", axes, buttons: [] }];
  expect(findMovedAxis(pad([-1, -1]), pad([-0.95, -0.5]))).toEqual({
    id: "p",
    axis: 1,
  });
  expect(findMovedAxis(pad([-1]), pad([-0.95]))).toBeNull();
  expect(findMovedAxis([], pad([1]))).toBeNull();
});

describe("compatibility", () => {
  const report = (id: string, ffbStatus: string, extra = {}) => ({
    id,
    game: " wreckfest ",
    ffbStatus,
    wheelDetection: "Yes",
    tweaksRequired: "No",
    devices: "None",
    ...extra,
  });
  const game = (...reviews: object[]) =>
    buildGames({ games: [{ id: "1", name: "Wreckfest" }] }, { reviews })[0];

  it("takes the result most reports agree on", () => {
    const ok = "Works correctly";
    expect(game().status).toBe("none");
    expect(game(report("1", ok), report("2", ok)).status).toBe("good");
    expect(game(report("1", "Has issues")).status).toBe("issue");
    expect(game(report("1", ok, { wheelDetection: "No" })).status).toBe("bad");
  });

  it("gives no verdict when reports disagree", () => {
    const g = game(report("1", "Works correctly"), report("2", "No FFB"));
    expect([g.status, g.isSplit]).toEqual(["issue", true]);
    expect(game(report("1", "No FFB")).isSplit).toBe(false);
  });

  it("finds instructions and lists the newest report first", () => {
    const g = game(
      report("9", "Works correctly"),
      report("10", "Works correctly", {
        tweaksRequired: "Yes\nEdit the file",
        devices: "Handbrake, H-Shifter",
      }),
    );
    expect(g.status).toBe("tweak");
    expect(g.reports.map((r) => r.id)).toEqual(["10", "9"]);
    expect(instructions(g.reports[0])).toBe("Edit the file");
    expect(g.devices).toEqual(["Handbrake", "H-Shifter"]);
  });

  it("survives broken data and puts untested games last", () => {
    expect(buildGames(null, "x")).toEqual([]);
    const list = buildGames(
      { games: [{ id: "1", name: "A" }, { id: "2", name: "Wreckfest" }, null] },
      { reviews: [report("1", "Works correctly"), { id: "2" }, 5] },
    );
    expect(list.map((g) => g.name)).toEqual(["Wreckfest", "A"]);
  });
});
