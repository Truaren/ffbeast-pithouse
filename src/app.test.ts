import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DEVICE_SETTINGS } from "@/config";
import { findMovedAxis } from "@/hooks/use-gamepads";
import { hotkeyFromEvent, hotkeyLabel } from "@/hotkey";
import {
  buildGames,
  instructions,
} from "@/pages/GameCompatibility/compatibility";
import {
  canFinish,
  isInverted,
  rawRange,
  sharedAxis,
  travelOf,
} from "@/pages/Pedals/capture";
import { applyCurve, movePoint, presetOf, PRESETS } from "@/pages/Pedals/curve";
import { parseSettings, serializeSettings } from "@/pages/Pedals/settings";
import {
  initialWizard,
  type WizardAction,
  wizardReducer,
  type WizardState,
} from "@/pages/Pedals/wizard";
import { GameCovers } from "@/pages/Profiles/games";
import { filterPresets } from "@/pages/Profiles/presets";
import { findPedalPad, pedalTravel } from "@/pedal-input";
import type { PedalName, ScanDevice } from "@/pedals";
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
import { diskWriter, flushWrites } from "@/stores/persist";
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

describe("pedal setup", () => {
  type Feet = Partial<Record<PedalName, number>>;
  /** Raw values of pedals from 0 to 1000, with a little noise. */
  type Model = (feet: Required<Feet>) => number[];
  const separate: Model = (f) => [
    500,
    950 - f.throttle * 900,
    100 + f.brake * 700,
    60 + f.clutch * 850,
  ];
  const oneAxis: Model = (f) => [
    500 + f.throttle * 450 - f.brake * 430,
    940 - f.clutch * 800,
  ];

  class Session {
    state: WizardState = initialWizard;
    now = 0;
    constructor(
      readonly model: Model,
      readonly extra: Partial<ScanDevice> = {},
    ) {}

    device(feet: Feet): ScanDevice {
      const noise = this.now % 32 ? 2 : -2;
      return {
        id: "usb",
        name: "Pedals",
        plugin: null,
        found: null,
        assigned: {},
        axes: this.model({ throttle: 0, brake: 0, clutch: 0, ...feet }).map(
          (v) => ({ min: 0, max: 1000, value: Math.round(v + noise) }),
        ),
        ...this.extra,
      };
    }
    dispatch(action: WizardAction) {
      this.state = wizardReducer(this.state, action);
    }
    hold(feet: Feet, ms: number) {
      for (let t = 0; t < ms; t += 16) {
        this.now += 16;
        const devices = [this.device(feet)];
        this.dispatch({ type: "scan", devices, now: this.now });
      }
    }
    /** Presses a pedal slowly, up to a part of its travel, and lets it go. */
    press(pedal: PedalName, depth = 1) {
      for (let i = 0; i <= 10; i++)
        this.hold({ [pedal]: (depth * i) / 10 }, 16);
      for (let i = 10; i >= 0; i--)
        this.hold({ [pedal]: (depth * i) / 10 }, 16);
    }
    begin(only?: PedalName, kept = {}) {
      this.hold({}, 50);
      this.dispatch({ type: "begin", id: "usb", kept, only, now: this.now });
    }
    act(type: "done" | "skip" | "startOver") {
      this.dispatch({ type, now: this.now });
    }
    travel(feet: Feet) {
      const values = this.device(feet).axes.map((a) => a.value! / 1000);
      return (["throttle", "brake", "clutch"] as const).map((p) => {
        const axis = this.state.assigned[p];
        return axis ? Math.round(travelOf(axis, values) * 100) : null;
      });
    }
    setUp(pedal: PedalName) {
      expect(this.state.capture?.pedal).toBe(pedal);
      this.hold({}, 700);
      this.press(pedal);
      this.press(pedal);
      this.act("done");
    }
  }

  it("finds the device that moves", () => {
    const s = new Session(separate);
    s.hold({}, 500);
    expect(s.state.wanted).toBeNull();
    s.press("brake");
    expect(s.state.wanted).toBe("usb");
  });

  for (const [name, model, axes, inverted] of [
    ["mixed axes", separate, [1, 2, 3], [true, false, false]],
    ["two pedals on one axis", oneAxis, [0, 0, 1], [false, true, true]],
  ] as const)
    it(`finds ${name}`, () => {
      const s = new Session(model);
      s.begin();
      for (const p of ["throttle", "brake", "clutch"] as const) s.setUp(p);
      expect(s.state.capture).toBeNull();
      const { throttle, brake, clutch } = s.state.assigned;
      const found = [throttle!, brake!, clutch!];
      expect(found.map((a) => a.axis)).toEqual(axes);
      expect(found.map(isInverted)).toEqual(inverted);
      expect(s.travel({})).toEqual([0, 0, 0]);
      expect(s.travel({ throttle: 1 })).toEqual([100, 0, 0]);
      expect(s.travel({ brake: 1 })).toEqual([0, 100, 0]);
      expect(s.travel({ clutch: 1 })).toEqual([0, 0, 100]);
      expect(sharedAxis(s.state.assigned)).toEqual(
        model === oneAxis ? ["throttle", "brake"] : null,
      );
    });

  it("collects until the user is done", () => {
    const s = new Session(separate);
    s.begin();
    s.hold({}, 700);
    s.act("done");
    expect(s.state.capture?.pedal).toBe("throttle");
    s.press("throttle", 0.5);
    const { lowest } = s.state.capture!;
    s.press("throttle", 1);
    s.hold({}, 3000);
    const { capture } = s.state;
    expect(capture?.pedal).toBe("throttle");
    expect(capture?.presses).toBe(2);
    expect(capture!.lowest).toBeLessThan(lowest - 0.3);
    expect(canFinish(capture!)).toBe(true);
    s.act("startOver");
    expect(s.state.capture).toMatchObject({ phase: "rest", presses: 0 });
  });

  it("another pedal on the same axis does not spoil the range", () => {
    const s = new Session(oneAxis);
    s.begin();
    s.hold({}, 700);
    s.press("throttle");
    s.press("brake");
    s.press("throttle");
    s.act("done");
    const { min, max } = rawRange(
      s.state.assigned.throttle!,
      s.device({}).axes,
    );
    expect(min).toBeGreaterThan(490);
    expect(max).toBeGreaterThan(930);
    // The throttle is taken, its axis is not.
    s.hold({}, 700);
    s.press("throttle");
    expect(s.state.capture?.phase).toBe("press");
  });

  it("a pedal that comes back late is still released", () => {
    const s = new Session((f) => [100 + f.throttle * 800]);
    s.begin();
    s.hold({}, 700);
    s.press("throttle");
    s.hold({ throttle: 0.05 }, 300);
    s.hold({ throttle: 1 }, 300);
    s.hold({ throttle: 0.05 }, 300);
    s.act("done");
    expect(s.travel({ throttle: 0.05 })[0]).toBe(0);
    expect(s.travel({ throttle: 1 })[0]).toBe(100);
  });

  it("skipping keeps an earlier calibration, or none", () => {
    const clutch = { axis: 3, rest: 0.06, end: 0.9 };
    const s = new Session(separate);
    s.begin(undefined, { clutch });
    s.act("skip");
    s.setUp("brake");
    s.act("skip");
    expect(s.state.capture).toBeNull();
    expect(s.state.assigned.throttle).toBeUndefined();
    expect(s.state.assigned.clutch).toEqual(clutch);
    expect(s.state.changed).toEqual(["brake"]);
  });

  it("can set up one pedal and leave the others alone", () => {
    const kept = {
      throttle: { axis: 1, rest: 0.95, end: 0.05 },
      brake: { axis: 2, rest: 0.1, end: 0.5 },
    };
    const s = new Session(separate);
    s.begin("brake", kept);
    s.setUp("brake");
    expect(s.state.capture).toBeNull();
    expect(s.state.assigned.throttle).toEqual(kept.throttle);
    expect(s.travel({ brake: 1 })).toEqual([0, 100, null]);
  });

  it("uses the known axes of a defined model and starts again if unplugged", () => {
    const s = new Session(separate, {
      plugin: "Known",
      assigned: { throttle: 1, brake: 2 },
    });
    s.begin();
    s.hold({}, 700);
    s.press("brake");
    expect(s.state.capture).toMatchObject({
      pedal: "throttle",
      phase: "press",
    });
    s.press("throttle");
    s.act("done");
    s.setUp("brake");
    expect(s.state.capture).toBeNull();
    s.dispatch({ type: "scan", devices: [], now: s.now });
    expect(s.state.deviceId).toBeNull();
  });
});

describe("pedal curves", () => {
  it("go through their points and never back down", () => {
    const steep = movePoint(PRESETS.Linear, 1, 0.45, 0.02);
    for (const points of [...Object.values(PRESETS), steep]) {
      for (const [x, y] of points) expect(applyCurve(points, x)).toBeCloseTo(y);
      let last = 0;
      for (let x = 0; x <= 1; x += 0.01) {
        const y = applyCurve(points, x);
        expect(y).toBeGreaterThanOrEqual(last - 1e-9);
        last = y;
      }
    }
    expect(applyCurve(PRESETS.Linear, 0.4)).toBeCloseTo(0.4);
    expect(presetOf(steep)).toBeNull();
  });

  it("points stay between their neighbors", () => {
    const p = movePoint(PRESETS.Linear, 2, 5, 5);
    expect(p[2][0]).toBeLessThan(p[3][0]);
    expect(p[2][1]).toBe(0.75);
    expect(movePoint(PRESETS.Linear, 0, 0.5, 0.1)[0]).toEqual([0, 0.1]);
  });

  it("settings of earlier versions keep their curves", () => {
    // Stored with the Y axis pointing down
    const old = JSON.stringify({
      curves: {
        clutch: [
          [0, 1],
          [0.25, 0.75],
          [0.5, 0.5],
          [0.75, 0.25],
          [1, 0],
        ],
        brake: [
          [0, 1],
          [0.25, 0.92],
          [0.5, 0.72],
          [0.75, 0.38],
          [1, 0],
        ],
        throttle: [
          [0, 1],
          [0.3, 0.6],
          [1, 0],
        ],
      },
      labels: { clutch: "C", brake: "B", throttle: "T" },
    });
    const settings = parseSettings(old);
    expect(presetOf(settings.curves.clutch)).toBe("Linear");
    expect(presetOf(settings.curves.brake)).toBe("Soft start");
    expect(settings.curves.throttle[1][1]).toBeCloseTo(0.4);
    expect(settings.labels.brake).toBe("B");
    const again = parseSettings(serializeSettings(settings));
    expect(presetOf(again.curves.brake)).toBe("Soft start");
    expect(presetOf(parseSettings("{broken").curves.brake)).toBe("Linear");
  });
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
  saved: [] as [string, unknown][],
  undo: () => undefined as void,
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => undefined),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (
    command: string,
    args?: {
      writes: { field: number; value: number }[];
      file?: string;
      value?: unknown;
    },
  ) => {
    if (command === "save_data" && args?.file) {
      backend.saved.push([args.file, args.value]);
      return null;
    }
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

describe("saving", () => {
  const numbers = () => backend.saved.filter(([, v]) => typeof v === "number");

  it("writes only the newest value, and at once when flushed", async () => {
    backend.saved.length = 0;
    const write = diskWriter<number>("preferences");
    write(1);
    write(2);
    await flushWrites();
    expect(numbers()).toEqual([["preferences", 2]]);
    await flushWrites();
    expect(numbers()).toHaveLength(1);
  });

  it("still writes after the delay without a flush", async () => {
    backend.saved.length = 0;
    const write = diskWriter<number>("profiles");
    write(3);
    expect(numbers()).toEqual([]);
    await new Promise((r) => setTimeout(r, 350));
    expect(numbers()).toEqual([["profiles", 3]]);
  });
});
