import { useEffect, useReducer, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui";
import { errorText, native, onNative } from "@/native";
import {
  getRange,
  type PedalChoice,
  type PedalConfig,
  type PedalName,
  type PedalStatus,
  type ScanDevice,
  withDeadzones,
  withRange,
} from "@/pedals";

import {
  type Assigned,
  canFinish,
  captureTravel,
  fromRaw,
  isInverted,
  normalize,
  type PedalAxis,
  rawRange,
  sharedAxis,
  toRaw,
  travelOf,
} from "./capture";
import { PedalDrawing } from "./PedalDrawing";
import {
  DEFAULT_LABELS,
  loadSettings,
  PEDALS,
  type PedalSettings,
  saveSettings,
} from "./settings";
import { SharedNote } from "./SharedNote";
import {
  currentDevice,
  initialWizard,
  wizardReducer,
  type WizardState,
} from "./wizard";

const CONNECT_TRIES = 20;
const CONNECT_PAUSE_MS = 150;
const NO_CONFIG: PedalConfig = {
  throtl_min: 0,
  throtl_max: 0,
  brake_min: 0,
  brake_max: 0,
  clutch_min: 0,
  clutch_max: 0,
};

/** Selects a definition and waits until its pedals answer. */
async function connect(plugin: string): Promise<PedalStatus> {
  let status = await native.pedalsStatus();
  if (status.active !== plugin) await native.pedalsSelect(plugin);
  for (let i = 0; i < CONNECT_TRIES; i++) {
    status = await native.pedalsStatus();
    if (status.connected && status.active === plugin) return status;
    await new Promise((resolve) => setTimeout(resolve, CONNECT_PAUSE_MS));
  }
  throw new Error("The pedals did not connect.");
}

/** The earlier calibration of a device, without dead zones. */
function earlier(
  device: ScanDevice,
  config: PedalConfig | null,
  inverted: Record<PedalName, boolean> | undefined,
): Assigned {
  const kept: Assigned = {};
  if (!config) return kept;
  for (const pedal of PEDALS) {
    const axis = device.assigned[pedal];
    const { min, max } = getRange(config, pedal);
    if (axis === undefined || min >= max) continue;
    const ends = [min, max].map((v) => fromRaw(v, device.axes[axis]));
    if (inverted?.[pedal]) ends.reverse();
    kept[pedal] = { axis, rest: ends[0], end: ends[1] };
  }
  return kept;
}

function hint({ deviceId, capture, devices }: WizardState): string {
  if (devices.length === 0) return "Connect your pedals with USB.";
  if (!deviceId) return "Press any pedal to find your device, or choose it.";
  if (!capture) return "All done. Press the pedals to check them.";
  if (capture.phase === "rest") return "Take your feet off the pedals.";
  if (capture.phase === "travel")
    return "Press it a few more times. Click Done when Min and Max stop changing.";
  return capture.pedal === "brake"
    ? "Press the brake as hard as you brake in a race."
    : `Press the ${capture.pedal} to the floor.`;
}

const PedalStep = ({
  pedal,
  label,
  state,
  values,
  device,
  actions,
}: {
  pedal: PedalName;
  label: string;
  state: WizardState;
  values: number[] | null;
  device: ScanDevice | undefined;
  actions: React.ReactNode;
}) => {
  const capture = state.capture?.pedal === pedal ? state.capture : null;
  const done = capture ? undefined : state.assigned[pedal];
  const isSkipped = state.skipped.includes(pedal);
  const isDecided = !state.capture && state.deviceId !== null;

  const range =
    capture?.phase === "travel"
      ? { axis: capture.axis, from: capture.lowest, to: capture.highest }
      : done && {
          axis: done.axis,
          from: Math.min(done.rest, done.end),
          to: Math.max(done.rest, done.end),
        };
  const travel = !values
    ? 0
    : capture
      ? captureTravel(capture, values)
      : done
        ? travelOf(done, values)
        : 0;
  const inverted =
    capture?.phase === "travel"
      ? capture.direction < 0
      : done !== undefined && isInverted(done);
  const raw = (part: number) =>
    range && device ? toRaw(part, device.axes[range.axis]) : null;
  const percent = (part: number) => `${Math.max(0, Math.min(1, part)) * 100}%`;

  const status = capture
    ? {
        rest: "Feet off",
        press: "Press now",
        travel:
          capture.presses === 1
            ? "Pressed once"
            : `Pressed ${capture.presses} times`,
      }[capture.phase]
    : done
      ? isSkipped
        ? "Kept as it was"
        : "Done"
      : isSkipped
        ? "Skipped"
        : "Waiting";

  return (
    <section
      className={`pedal_card ${pedal} ${capture ? "current" : done || isDecided ? "" : "waiting"}`}
      aria-current={capture ? "step" : undefined}
    >
      <header>
        <h2>{label}</h2>
        <span
          className={`pedal_chip ${capture ? "now" : done && !isSkipped ? "good" : ""}`}
        >
          {status}
        </span>
      </header>
      <PedalDrawing pedal={pedal} travel={travel} />
      <div className="pedal_span">
        {range && (
          <i
            style={{
              left: percent(range.from),
              width: `calc(${percent(range.to)} - ${percent(range.from)})`,
            }}
          />
        )}
        {range && values && <u style={{ left: percent(values[range.axis]) }} />}
      </div>
      <div className="pedal_limits">
        <span>
          Min<strong>{raw(range ? range.from : 0) ?? "-"}</strong>
        </span>
        {inverted && <em>Inverted</em>}
        <span>
          Max<strong>{raw(range ? range.to : 0) ?? "-"}</strong>
        </span>
      </div>
      <footer>{actions}</footer>
    </section>
  );
};

export const SetupWizard = ({
  status: latestStatus,
  labels,
  only,
  onClose,
}: {
  status: PedalStatus;
  labels: Record<PedalName, string>;
  /** Sets up one pedal of the active device. */
  only: PedalName | null;
  onClose: () => void;
}) => {
  const [state, dispatch] = useReducer(wizardReducer, initialWizard);
  // As it was when the setup was opened; choosing a device changes it.
  const [status] = useState(latestStatus);
  const { active } = status;
  const [isBusy, setIsBusy] = useState(false);
  /** Calibration of a known device, which reports unscaled values meanwhile. */
  const originalConfig = useRef<PedalConfig | null>(null);
  const isOpening = useRef(false);
  const isClosed = useRef(false);

  useEffect(() => {
    const stop = onNative("pedals:scan", (devices) =>
      dispatch({ type: "scan", devices, now: performance.now() }),
    );
    // One pedal is set up with the definition in use; the full setup looks for
    // itself, because other devices can have the same USB ID.
    native.pedalsScan(true, only ? active : null).catch((e: unknown) => {
      toast.error("The setup cannot listen to USB", {
        description: errorText(e),
      });
    });
    return () => {
      stop();
      native.pedalsScan(false).catch(console.error);
    };
  }, [only, active]);

  /** Puts back what a known device had before. */
  const restoreConfig = async () => {
    const config = originalConfig.current;
    originalConfig.current = null;
    if (config) await native.pedalsSetConfig(config, false);
  };

  const open = async (device: ScanDevice) => {
    if (isOpening.current) return;
    isOpening.current = true;
    try {
      await restoreConfig();
      const id = device.plugin ?? device.found;
      const inverted = status.plugins.find((p) => p.id === id)?.inverted;
      let calibrated = id ? loadSettings(id).calibrated : null;
      if (device.plugin) {
        const { config, defaults } = await connect(device.plugin);
        if (!config || !defaults)
          throw new Error("The calibration of these pedals is not accessible.");
        calibrated ??= config;
        originalConfig.current = config;
        // Full range, so the pedals report unscaled values meanwhile.
        await native.pedalsSetConfig(defaults, false);
        // Closed in the meantime
        if (isClosed.current) await restoreConfig();
      }
      dispatch({
        type: "begin",
        id: device.id,
        kept: earlier(device, calibrated, inverted),
        only: only ?? undefined,
        now: performance.now(),
      });
    } catch (e) {
      toast.error("These pedals cannot be set up", {
        description: errorText(e),
      });
      dispatch({ type: "want", id: null });
    } finally {
      isOpening.current = false;
    }
  };

  // Opens the device that moved, was clicked, or is in use already.
  const wantedId =
    state.deviceId !== null
      ? null
      : (state.wanted ??
        (only
          ? state.devices.find((d) => d.plugin === active || d.found === active)
              ?.id
          : null));
  useEffect(() => {
    const device = state.devices.find((d) => d.id === wantedId);
    if (device) void open(device);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per device
  }, [wantedId]);

  const device = currentDevice(state);
  const values = device ? normalize(device.axes) : null;
  const shared = device?.plugin ? null : sharedAxis(state.assigned);
  const isDone = device !== undefined && state.capture === null;
  const now = () => performance.now();

  /** Puts everything back, unless the pedals were saved. */
  const undo = async () => {
    if (isClosed.current) return;
    isClosed.current = true;
    await restoreConfig();
    const current = await native.pedalsStatus();
    if (current.active !== active) await native.pedalsSelect(active);
  };

  const cancel = async () => {
    setIsBusy(true);
    await undo().catch((e: unknown) => {
      toast.error("The earlier pedals were not restored", {
        description: errorText(e),
      });
    });
    onClose();
  };

  // Leaving the page cancels as well.
  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  });
  useEffect(
    () => () => {
      undoRef.current().catch(console.error);
    },
    [],
  );

  /** New pedals start without dead zones, the others keep theirs. */
  const settingsFor = (id: string, calibrated: PedalConfig): PedalSettings => {
    const settings = loadSettings(id);
    const deadzones = { ...settings.deadzones };
    const hidden = { ...settings.hidden };
    for (const pedal of state.changed) {
      deadzones[pedal] = { min: 0, max: 0 };
      hidden[pedal] = false;
    }
    return { ...settings, calibrated, deadzones, hidden };
  };

  const saveKnown = async (device: ScanDevice, plugin: string) => {
    const config = originalConfig.current;
    if (!config) return;
    let next = config;
    let calibrated = loadSettings(plugin).calibrated ?? config;
    for (const pedal of state.changed) {
      const axis = state.assigned[pedal];
      if (!axis) continue;
      const range = rawRange(axis, device.axes);
      next = withRange(next, pedal, range);
      calibrated = withRange(calibrated, pedal, range);
    }
    await native.pedalsSetConfig(next, true);
    originalConfig.current = null;
    saveSettings(plugin, settingsFor(plugin, calibrated));
  };

  const saveFound = async (device: ScanDevice) => {
    const entries = Object.entries(state.assigned) as [PedalName, PedalAxis][];
    const deadzones = device.found
      ? loadSettings(device.found).deadzones
      : null;
    const choices: Partial<Record<PedalName, PedalChoice>> = {};
    let calibrated = NO_CONFIG;
    for (const [pedal, axis] of entries) {
      const range = rawRange(axis, device.axes);
      const inverted = isInverted(axis);
      calibrated = withRange(calibrated, pedal, range);
      choices[pedal] = {
        axis: axis.axis,
        inverted,
        ...(deadzones && !state.changed.includes(pedal)
          ? withDeadzones(range, deadzones[pedal], inverted)
          : range),
      };
    }
    await native.pedalsUseFound(device.id, choices);
    const { active: id } = await native.pedalsStatus();
    saveSettings(id, settingsFor(id, calibrated));
  };

  const save = async () => {
    if (!device) return;
    // Nothing was set up, so nothing changes.
    if (state.changed.length === 0) return cancel();
    setIsBusy(true);
    try {
      await (device.plugin
        ? saveKnown(device, device.plugin)
        : saveFound(device));
      isClosed.current = true;
      toast.success("Pedals saved");
      onClose();
    } catch (e) {
      toast.error("The pedals were not saved", { description: errorText(e) });
      setIsBusy(false);
    }
  };

  const actions = (pedal: PedalName) => {
    if (state.capture?.pedal === pedal)
      return (
        <>
          <Button
            variant="secondary"
            onClick={() => dispatch({ type: "skip", now: now() })}
          >
            Skip
          </Button>
          <Button
            variant="secondary"
            disabled={state.capture.phase !== "travel"}
            onClick={() => dispatch({ type: "startOver", now: now() })}
          >
            Start over
          </Button>
          <Button
            disabled={!canFinish(state.capture)}
            onClick={() => dispatch({ type: "done", now: now() })}
          >
            Done
          </Button>
        </>
      );
    const isMissing = device?.plugin && device.assigned[pedal] === undefined;
    if (!isDone || isMissing) return null;
    return (
      <Button
        variant="secondary"
        onClick={() => dispatch({ type: "redo", pedal, now: now() })}
      >
        {state.assigned[pedal] ? "Calibrate again" : "Calibrate"}
      </Button>
    );
  };

  return (
    <div className="pedals_page pedals_setup">
      <header className="pedals_bar">
        <div>
          <h1>Set up pedals</h1>
          <p role="status">{hint(state)}</p>
        </div>
        <div className="pedals_devices">
          {state.devices
            .filter((d) => !only || d.id === state.deviceId)
            .map((d) => (
              <button
                key={d.id}
                type="button"
                aria-pressed={d.id === state.deviceId}
                onClick={() => {
                  if (d.id !== state.deviceId) void open(d);
                }}
              >
                <b>{d.name}</b>
                <small>
                  {d.axes.length === 1 ? "1 axis" : `${d.axes.length} axes`}
                </small>
              </button>
            ))}
        </div>
      </header>

      <div className="pedals_grid">
        {PEDALS.map((pedal) => (
          <PedalStep
            key={pedal}
            pedal={pedal}
            label={labels[pedal] ?? DEFAULT_LABELS[pedal]}
            state={state}
            values={values}
            device={device}
            actions={actions(pedal)}
          />
        ))}
      </div>

      {isDone && shared && <SharedNote pedals={shared} labels={labels} />}

      <footer className="pedals_setup_footer">
        <Button
          variant="secondary"
          disabled={isBusy}
          onClick={() => void cancel()}
        >
          Cancel
        </Button>
        <Button disabled={!isDone || isBusy} onClick={() => void save()}>
          Finish
        </Button>
      </footer>
    </div>
  );
};
