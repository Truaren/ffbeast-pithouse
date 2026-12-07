import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DEVICE_SETTINGS } from "@/config";
import { findMovedAxis } from "@/hooks/use-gamepads";
import { hotkeyFromEvent, hotkeyLabel } from "@/hotkey";
import {
  buildGames,
  instructions,
} from "@/pages/GameCompatibility/compatibility";
import { GameCovers } from "@/pages/Profiles/games";
import { filterPresets } from "@/pages/Profiles/presets";
import { findPedalPad, pedalTravel } from "@/pedal-input";
import { withDeadzones } from "@/pedals";
import { installPreset, switchProfile } from "@/profile-actions";
import { matchesSearch, parsePresets } from "@/server";
import { moveItem, sidebarItems } from "@/sidebar-items";
import {
  initStoreCoordinator,
  useDeviceSettingsStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";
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

it("bound pedals report how far they are pressed", () => {
  const pads = [
    { id: "Wheel", axes: [1, 1, 1] },
    { id: "FEEL VR Pedals", axes: [-1, 0, 1] },
  ];
  const own = {
    pedalBindings: { Throttle: 1, Brake: 2, Clutch: 7 },
    invertedPedals: ["Brake"],
  };
  const pad = findPedalPad(pads, "");
  expect(pad?.id).toBe("FEEL VR Pedals");
  expect(findPedalPad(pads, "Wheel")?.id).toBe("Wheel");
  expect(findPedalPad(pads, "Unplugged")).toBeUndefined();
  expect(pedalTravel(pad, "Throttle", own)).toBe(50);
  expect(pedalTravel(pad, "Brake", own)).toBe(0);
  expect(pedalTravel(pad, "Clutch", own)).toBe(0);
  expect(pedalTravel(undefined, "Brake", own)).toBe(0);
});

it("the sidebar keeps the order of the user and adds new pages last", () => {
  const order = (items: { id: string }[]) => items.map((i) => i.id).join("");
  const config = [
    { id: "c", visible: true, order: 0 },
    { id: "gone", visible: true, order: 1 },
    { id: "a", visible: false, order: 2 },
  ];
  const items = sidebarItems(["a", "b", "c", "d"], config);
  expect(order(items)).toBe("cabd");
  expect(items.map((i) => i.visible)).toEqual([true, false, true, true]);
  expect(order(sidebarItems(["a", "b"]))).toBe("ab");

  expect(order(moveItem(items, 0, 2))).toBe("abcd");
  expect(order(moveItem(items, 3, 0))).toBe("dcab");
  expect(order(moveItem(items, 1, 99))).toBe("cbda");
  const moved = moveItem(items, 3, 0);
  expect(order(sidebarItems(["a", "b", "c", "d"], moved))).toBe("dcab");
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

const backend = vi.hoisted(() => ({
  /** Motion range of every finished write. */
  written: [] as number[],
  delays: [] as number[],
  undo: () => undefined as void,
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => undefined),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (
    command: string,
    args?: { writes: { field: number; value: number }[] },
  ) => {
    if (command !== "wheel_write" || !args) return null;
    await new Promise((r) => setTimeout(r, backend.delays.shift() ?? 0));
    const range = args.writes.find((w) => w.field === 5);
    if (range) backend.written.push(range.value);
    return null;
  },
}));
vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: (_: string, o?: { action?: { onClick: () => void } }) => {
      if (o?.action) backend.undo = o.action.onClick;
    },
  },
}));

// Applying preferences also sets the theme of the page.
vi.stubGlobal("document", {
  documentElement: { getAttribute: () => null, setAttribute: () => undefined },
});

describe("switching profiles", () => {
  const store = useProfileStore.getState;
  const live = () => useDeviceSettingsStore.getState().settings;
  const add = (name: string, motionRange: number) =>
    store().addProfile(
      {
        name,
        deviceSettings: {
          ...rig,
          effects: { ...rig.effects, motionRange },
        },
        appPreferences: {},
      },
      false,
    );
  let a: string, b: string;

  beforeEach(() => {
    useProfileStore.setState({
      profiles: [],
      activeProfile: null,
      isDirty: false,
      toApply: null,
    });
    useWheelStore.setState({ isConnected: true });
    useDeviceSettingsStore.setState({ settings: rig });
    backend.written = [];
    backend.delays = [];
    a = add("A", 400).id;
    b = add("B", 900).id;
    return initStoreCoordinator();
  });

  it("leaves the wheel with the last choice, even if a write is slow", async () => {
    backend.delays = [30, 0];
    switchProfile(a);
    switchProfile(b);
    await vi.waitFor(() => expect(backend.written).toEqual([400, 900]));
  });

  it("can be undone with unsaved changes", async () => {
    switchProfile(a);
    useDeviceSettingsStore
      .getState()
      .updateSetting(SettingField.MotionRange, 777);
    store().markDirty();
    switchProfile(b);
    expect([live().effects.motionRange, store().isDirty]).toEqual([900, false]);
    backend.undo();
    expect(store().activeProfile?.id).toBe(a);
    expect([live().effects.motionRange, store().isDirty]).toEqual([777, true]);
    await vi.waitFor(() => expect(backend.written).toEqual([400, 900, 777]));
    // The saved profile itself was never changed.
    expect(store().profiles[0].deviceSettings.effects.motionRange).toBe(400);
  });

  it("keeps the place and selection of a deleted profile for undo", () => {
    switchProfile(a);
    const undo = store().deleteProfile(a);
    expect([store().profiles.length, store().activeProfile]).toEqual([1, null]);
    undo();
    expect(store().profiles.map((p) => p.id)).toEqual([a, b]);
    expect(store().activeProfile?.id).toBe(a);
  });

  const [preset] = parsePresets({
    presets: [
      {
        id: "9",
        name: "Shared",
        profileData: {
          name: "x",
          deviceSettings: {
            effects: { motionRange: 540 },
            hardware: { powerLimit: 100, polePairs: 3 },
          },
        },
      },
    ],
  });

  it("only installing a preset does not touch the wheel", () => {
    switchProfile(a);
    installPreset(preset, "iRacing", false);
    expect(store().activeProfile?.id).toBe(a);
    expect(live().effects.motionRange).toBe(400);
    const added = store().profiles[2];
    expect([added.presetId, added.game]).toEqual(["9", "iRacing"]);
    expect(added.deviceSettings.hardware.powerLimit).toBe(30);
    backend.undo();
    expect(store().profiles.map((p) => p.id)).toEqual([a, b]);
  });

  it("installing and using a preset can be undone", () => {
    switchProfile(a);
    installPreset(preset, "", true);
    expect(live().effects.motionRange).toBe(540);
    expect(live().hardware.powerLimit).toBe(30);
    backend.undo();
    expect(store().profiles.map((p) => p.id)).toEqual([a, b]);
    expect(store().activeProfile?.id).toBe(a);
    expect(live().effects.motionRange).toBe(400);
  });

  it("a preset installed without a wheel has no power limit of its own", () => {
    useWheelStore.setState({ isConnected: false });
    installPreset(preset, "", false);
    const { deviceSettings } = store().profiles[2];
    expect(deviceSettings.hardware).toEqual({});
    const later = applyWrites(rig, profileWrites(deviceSettings));
    expect(later.effects.motionRange).toBe(540);
    expect(later.hardware).toEqual(rig.hardware);
  });

  it("has no limit on the number of profiles and keeps their games", () => {
    const profiles = Array.from({ length: 30 }, (_, i) => ({
      ...store().profiles[0],
      name: `P${i}`,
      game: "iRacing",
    }));
    expect(store().importProfiles(JSON.stringify({ profiles }))).toBe(30);
    expect(store().profiles.at(-1)?.game).toBe("iRacing");
  });
});

it("finds the game of old profiles and presets", () => {
  const covers = new GameCovers([{ name: "iRacing", image: "i.jpg" }]);
  const of = (wheelName: string, game?: string) =>
    covers.ofProfile({
      id: "1",
      name: "x",
      game,
      deviceSettings: rig,
      appPreferences: { wheelName },
    });
  expect(of("iRacing")).toBe("iRacing");
  expect(of("FSR V2 Steering Wheel")).toBe("");
  expect(of("iRacing", "")).toBe("");
  expect(covers.image(" IRACING ")).toBe("i.jpg");
  expect(covers.image("Euro Truck Simulator 2")).toContain("227300");
  expect(covers.ofPreset({ appPreferences: { wheelName: "Generic" } })).toBe(
    "",
  );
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

  it("are filtered by game and sorted", () => {
    const entry = (id: string, wheelName: string, installs: number) => ({
      ...valid,
      id,
      installs,
      profileData: { ...valid.profileData, appPreferences: { wheelName } },
    });
    const presets = parsePresets({
      presets: [entry("1", "A", 1), entry("2", "B", 5), entry("3", "A", 9)],
    });
    const ids = (game: string) =>
      filterPresets(
        presets,
        { game, sort: "installs", search: "" },
        new GameCovers([]),
      ).map((p) => p.id);
    expect(ids("")).toEqual(["3", "2", "1"]);
    expect(ids("A")).toEqual(["3", "1"]);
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
