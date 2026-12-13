import "./style.scss";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button, MarkdownModal, Select } from "@/components/ui";
import { errorText, native, onNative } from "@/native";
import {
  getRange,
  type PedalConfig,
  type PedalName,
  type PedalStatus,
  type Range,
  withDeadzones,
  withRange,
} from "@/pedals";

import { resetPedalTravel, usePedalLive } from "./live";
import { PedalCard } from "./PedalCard";
import {
  DEFAULT_LABELS,
  defaultSettings,
  loadSettings,
  PEDALS,
  type PedalSettings,
  saveSettings,
} from "./settings";
import { SetupWizard } from "./SetupWizard";
import { SharedNote } from "./SharedNote";

const MoreMenu = ({
  status,
  isRecording,
  onSelect,
  onRecord,
  onReadme,
}: {
  status: PedalStatus | null;
  isRecording: boolean;
  onSelect: (id: string) => void;
  onRecord: () => void;
  onReadme: () => void;
}) => {
  const menu = useRef<HTMLDivElement>(null);
  const act = (action: () => void) => () => {
    menu.current?.hidePopover();
    action();
  };
  return (
    <>
      <Button
        variant="secondary"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          if (!menu.current) return;
          menu.current.style.right = `${window.innerWidth - r.right}px`;
          menu.current.style.top = `${r.bottom + 6}px`;
          menu.current.showPopover();
        }}
      >
        More
      </Button>
      <div ref={menu} popover="auto" className="pedals_menu">
        <span>Pedal model</span>
        <Select
          label="Pedal model"
          value={status?.active ?? ""}
          options={(status?.plugins ?? []).map((p) => ({
            value: p.id,
            label: p.id.startsWith("found:") ? `${p.name} (set up)` : p.name,
          }))}
          onChange={(id) => act(() => onSelect(id))()}
        />
        <button
          type="button"
          disabled={!status?.connected}
          onClick={act(onRecord)}
        >
          {isRecording ? "Stop recording and save" : "Record debug data"}
        </button>
        <button type="button" onClick={act(onReadme)}>
          How to add a model by hand
        </button>
      </div>
    </>
  );
};

export const Pedals = () => {
  const [status, setStatus] = useState<PedalStatus | null>(null);
  const [settings, setSettings] = useState<PedalSettings>(defaultSettings);
  /** The setup: closed, for all pedals, or for one. */
  const [setup, setSetup] = useState<"closed" | "all" | PedalName>("closed");
  const [isRecording, setIsRecording] = useState(false);
  const [readme, setReadme] = useState<string | null>(null);

  /**
   * Newer than what is on the screen while changes follow each other quickly,
   * so none of them gets lost.
   */
  const latest = useRef<{
    settings: PedalSettings;
    config: PedalConfig | null;
  }>({ settings, config: null });
  const writes = useRef(Promise.resolve());

  const active = status?.active;
  const plugin = status?.plugins.find((p) => p.id === active);
  const isConnected = status?.connected ?? false;
  const { labels, hidden, deadzones } = settings;

  const refresh = useCallback(async () => {
    try {
      const next = await native.pedalsStatus();
      const loaded = loadSettings(next.active);
      latest.current = { settings: loaded, config: next.config };
      setStatus(next);
      setSettings(loaded);
    } catch (e) {
      toast.error("Pedals", { description: errorText(e) });
    }
  }, []);

  useEffect(() => {
    const stops = [
      onNative("pedals:connected", () => void refresh()),
      onNative("pedals:disconnected", () => {
        resetPedalTravel();
        setIsRecording(false);
        void refresh();
      }),
      onNative("pedals:live", (live) => usePedalLive.setState(live.telemetry)),
    ];
    // Asks the backend, so the state is set after the effect has run.
    const timer = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, [refresh]);

  const update = (patch: Partial<PedalSettings>, persist = true) => {
    const next = { ...latest.current.settings, ...patch };
    latest.current.settings = next;
    setSettings(next);
    if (active && persist) saveSettings(active, next);
  };

  const applyDeadzone = (pedal: PedalName, deadzone: Range) => {
    const { settings, config } = latest.current;
    if (!config) {
      toast.error("The calibration of these pedals is not accessible.");
      return;
    }
    const calibrated = settings.calibrated ?? config;
    const range = withDeadzones(
      getRange(calibrated, pedal),
      deadzone,
      plugin?.inverted[pedal] ?? false,
    );
    const next = withRange(config, pedal, range);
    latest.current.config = next;
    update({
      calibrated,
      deadzones: { ...settings.deadzones, [pedal]: deadzone },
    });
    // One after the other, so the last one stays.
    writes.current = writes.current
      .then(() => native.pedalsSetConfig(next, true))
      .catch((e: unknown) => {
        toast.error("The deadzone was not applied", {
          description: errorText(e),
        });
      });
  };

  const select = async (id: string) => {
    try {
      await native.pedalsSelect(id);
      resetPedalTravel();
      await refresh();
    } catch (e) {
      toast.error("The model was not changed", { description: errorText(e) });
    }
  };

  const toggleRecording = async () => {
    try {
      if (!isRecording) {
        await native.pedalsStartRecording();
        setIsRecording(true);
        return;
      }
      setIsRecording(false);
      const path = await native.pedalsStopRecording();
      if (path) toast.success("Debug data saved", { description: path });
    } catch (e) {
      toast.error("Recording failed", { description: errorText(e) });
    }
  };

  if (setup !== "closed" && status)
    return (
      <SetupWizard
        status={status}
        labels={labels}
        only={setup === "all" ? null : setup}
        onClose={() => {
          setSetup("closed");
          void refresh();
        }}
      />
    );

  const hiddenPedals = PEDALS.filter((p) => hidden[p]);

  return (
    <div className="pedals_page">
      <header className="pedals_bar">
        <div>
          <h1>Pedals</h1>
          <p>
            <i className={isConnected ? "connected" : ""} />
            {isConnected
              ? plugin?.name
              : plugin
                ? `${plugin.name}, not connected`
                : "Not connected"}
          </p>
        </div>
        {isRecording && (
          <Button variant="tonal" onClick={() => void toggleRecording()}>
            Stop recording
          </Button>
        )}
        {hiddenPedals.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => update({ hidden: defaultSettings().hidden })}
          >
            Show {hiddenPedals.map((p) => labels[p]).join(", ")}
          </Button>
        )}
        <Button disabled={!status} onClick={() => setSetup("all")}>
          Set up pedals
        </Button>
        <MoreMenu
          status={status}
          isRecording={isRecording}
          onSelect={(id) => void select(id)}
          onRecord={() => void toggleRecording()}
          onReadme={() => {
            native
              .pedalsReadme()
              .then(setReadme)
              .catch((e: unknown) => toast.error(errorText(e)));
          }}
        />
      </header>

      <SharedNote pedals={plugin?.shared ?? []} labels={labels} />

      <div className="pedals_grid">
        {PEDALS.filter((p) => !hidden[p]).map((pedal) => {
          const set = <K extends "curves" | "reversed" | "labels" | "hidden">(
            key: K,
            value: PedalSettings[K][PedalName],
          ) => update({ [key]: { ...settings[key], [pedal]: value } });
          return (
            <PedalCard
              key={pedal}
              pedal={pedal}
              label={labels[pedal]}
              points={settings.curves[pedal]}
              isReversed={settings.reversed[pedal]}
              deadzone={deadzones[pedal]}
              isConnected={isConnected}
              isMissing={plugin?.missing.includes(pedal) ?? false}
              onPoints={(points) => set("curves", points)}
              onReverse={(on) => set("reversed", on)}
              onDeadzone={(deadzone) =>
                update(
                  {
                    deadzones: {
                      ...latest.current.settings.deadzones,
                      [pedal]: deadzone,
                    },
                  },
                  false,
                )
              }
              onDeadzoneDone={(deadzone) => applyDeadzone(pedal, deadzone)}
              onCalibrate={() => setSetup(pedal)}
              onRename={(name) => set("labels", name || DEFAULT_LABELS[pedal])}
              onHide={() => set("hidden", true)}
            />
          );
        })}
      </div>

      <p className="pedals_hint">
        Curves and Reverse only change the preview here. Games read the pedals
        directly; calibration and deadzones reach them if the pedals can store
        them.
      </p>

      <MarkdownModal
        isOpen={readme !== null}
        onClose={() => setReadme(null)}
        title="Pedal definitions"
        markdownContent={readme ?? ""}
      />
    </div>
  );
};
