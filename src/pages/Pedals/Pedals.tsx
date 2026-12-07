import "./style.scss";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  Button,
  MarkdownModal,
  RangeInput,
  Select,
  ToggleSwitch,
} from "@/components/ui";
import { errorText, native, onNative } from "@/native";
import {
  getRange,
  type PedalConfig,
  type PedalName,
  type PedalPlugin,
  type PedalStatus,
  type Range,
  withDeadzones,
  withRange,
} from "@/pedals";

// ─── Types ────────────────────────────────────────────────────────────────────
type Pt = [number, number];
type Preset = "linear" | "exp" | "log" | "s-curve" | "custom";

interface CalibrationState {
  /** The pedal being calibrated, if any. */
  pedal: PedalName | null;
  minRaw: number | null;
  maxRaw: number | null;
  ignoreUntil: number;
}

const NO_CALIBRATION: CalibrationState = {
  pedal: null,
  minRaw: null,
  maxRaw: null,
  ignoreUntil: 0,
};

const PEDALS: PedalName[] = ["clutch", "brake", "throttle"];
const DEFAULT_LABELS: Record<PedalName, string> = {
  clutch: "Clutch",
  brake: "Brake",
  throttle: "Throttle",
};
const PEDAL_COLORS: Record<PedalName, string> = {
  clutch: "#a78bfa",
  brake: "#f87171",
  throttle: "#34d399",
};

// ─── Curve math ───────────────────────────────────────────────────────────────
const SVG_W = 300,
  SVG_H = 200,
  PAD = 10;

const PRESETS: Record<Exclude<Preset, "custom">, Pt[]> = {
  linear: [
    [0, 1],
    [0.25, 0.75],
    [0.5, 0.5],
    [0.75, 0.25],
    [1, 0],
  ],
  exp: [
    [0, 1],
    [0.25, 0.92],
    [0.5, 0.72],
    [0.75, 0.38],
    [1, 0],
  ],
  log: [
    [0, 1],
    [0.25, 0.62],
    [0.5, 0.28],
    [0.75, 0.08],
    [1, 0],
  ],
  "s-curve": [
    [0, 1],
    [0.25, 0.85],
    [0.5, 0.5],
    [0.75, 0.15],
    [1, 0],
  ],
};

/** The preset a curve equals, or "custom". */
function presetOf(pts: Pt[]): Preset {
  const curve = JSON.stringify(pts);
  const match = Object.entries(PRESETS).find(
    ([, preset]) => JSON.stringify(preset) === curve,
  );
  return match ? (match[0] as Preset) : "custom";
}

function buildSplinePath(pts: Pt[]): string {
  if (pts.length < 2) return "";
  const m = pts.map(([nx, ny]): [number, number] => [
    nx * (SVG_W - PAD * 2) + PAD,
    ny * (SVG_H - PAD * 2) + PAD,
  ]);
  let d = `M ${m[0][0]},${m[0][1]}`;
  for (let i = 0; i < m.length - 1; i++) {
    const p0 = m[Math.max(0, i - 1)],
      p1 = m[i],
      p2 = m[i + 1],
      p3 = m[Math.min(m.length - 1, i + 2)],
      a = 0.5;
    d += ` C ${p1[0] + ((p2[0] - p0[0]) * a) / 3},${p1[1] + ((p2[1] - p0[1]) * a) / 3} ${p2[0] - ((p3[0] - p1[0]) * a) / 3},${p2[1] - ((p3[1] - p1[1]) * a) / 3} ${p2[0]},${p2[1]}`;
  }
  return d;
}

function applyCurve(pts: Pt[], t: number): number {
  for (let i = 0; i < pts.length - 1; i++) {
    if (t >= pts[i][0] && t <= pts[i + 1][0]) {
      const lt = (t - pts[i][0]) / (pts[i + 1][0] - pts[i][0]),
        s = lt * lt * (3 - 2 * lt);
      return 1 - (pts[i][1] + (pts[i + 1][1] - pts[i][1]) * s);
    }
  }
  return t <= pts[0][0] ? 1 - pts[0][1] : 1 - pts[pts.length - 1][1];
}

// ─── Persistence ──────────────────────────────────────────────────────────────
interface SavedSettings {
  curves: Record<PedalName, Pt[]>;
  reversed: Record<PedalName, boolean>;
  deadzones: Record<PedalName, Range>;
  /** Calibrated range without dead zones. */
  calibrated: PedalConfig | null;
  labels: Record<PedalName, string>;
  hidden: Record<PedalName, boolean>;
}

const forEachPedal = <T,>(value: T): Record<PedalName, T> => ({
  clutch: value,
  brake: value,
  throttle: value,
});

const defaultSettings = (): SavedSettings => ({
  curves: forEachPedal(PRESETS.linear),
  reversed: forEachPedal(false),
  deadzones: forEachPedal({ min: 0, max: 0 }),
  calibrated: null,
  labels: DEFAULT_LABELS,
  hidden: forEachPedal(false),
});

/** Raw values differ between pedal models, so each has its own settings. */
const storageKey = (plugin: string) => `pithouse_pedals_v3:${plugin}`;

function loadSettings(plugin: string): SavedSettings {
  try {
    const stored = localStorage.getItem(storageKey(plugin));
    return {
      ...defaultSettings(),
      ...(stored ? (JSON.parse(stored) as Partial<SavedSettings>) : {}),
    };
  } catch {
    return defaultSettings();
  }
}

function saveSettings(plugin: string, settings: SavedSettings) {
  localStorage.setItem(storageKey(plugin), JSON.stringify(settings));
}

// ─── Preset Icons ─────────────────────────────────────────────────────────────
const PresetIcon = ({ preset }: { preset: Preset }) => {
  switch (preset) {
    case "linear":
      return (
        <svg viewBox="0 0 40 30">
          <line
            x1="4"
            y1="26"
            x2="36"
            y2="4"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case "s-curve":
      return (
        <svg viewBox="0 0 40 30">
          <path
            d="M4,26 C12,26 14,15 20,15 C26,15 28,4 36,4"
            stroke="currentColor"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "exp":
      return (
        <svg viewBox="0 0 40 30">
          <path
            d="M4,26 Q20,26 36,4"
            stroke="currentColor"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "log":
      return (
        <svg viewBox="0 0 40 30">
          <path
            d="M4,26 Q20,4 36,4"
            stroke="currentColor"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "custom":
      return (
        <svg viewBox="0 0 40 30">
          <path
            d="M4,26 C14,22 18,10 28,8 L36,4"
            stroke="currentColor"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="20" cy="15" r="2.5" fill="currentColor" />
        </svg>
      );
  }
};

// ─── Curve Editor ─────────────────────────────────────────────────────────────
const CurveEditor = ({
  pedal,
  pts,
  onChange,
  liveRatio,
}: {
  pedal: PedalName;
  pts: Pt[];
  onChange: (p: Pt[]) => void;
  liveRatio: number;
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragIdx = useRef<number | null>(null);
  const color = PEDAL_COLORS[pedal];
  const pathData = buildSplinePath(pts);
  const fillData =
    pathData + ` L${SVG_W - PAD},${SVG_H - PAD} L${PAD},${SVG_H - PAD} Z`;
  const barX = liveRatio * (SVG_W - PAD * 2) + PAD;

  function toNorm(e: React.PointerEvent) {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (SVG_W / rect.width),
      y: (e.clientY - rect.top) * (SVG_H / rect.height),
    };
  }
  function onDown(e: React.PointerEvent<SVGSVGElement>) {
    const pos = toNorm(e);
    if (!pos) return;
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i][0] * (SVG_W - PAD * 2) + PAD,
        py = pts[i][1] * (SVG_H - PAD * 2) + PAD;
      if (Math.hypot(pos.x - px, pos.y - py) < 14) {
        dragIdx.current = i;
        (e.target as SVGElement).setPointerCapture(e.pointerId);
        return;
      }
    }
  }
  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (dragIdx.current === null) return;
    const pos = toNorm(e);
    if (!pos) return;
    const i = dragIdx.current;
    const nx = Math.max(0, Math.min(1, (pos.x - PAD) / (SVG_W - PAD * 2)));
    const ny = Math.max(0, Math.min(1, (pos.y - PAD) / (SVG_H - PAD * 2)));
    const minX = i > 0 ? pts[i - 1][0] + 0.01 : 0,
      maxX = i < pts.length - 1 ? pts[i + 1][0] - 0.01 : 1;
    const fx =
      i === 0
        ? 0
        : i === pts.length - 1
          ? 1
          : Math.max(minX, Math.min(maxX, nx));
    onChange(pts.map((p, idx) => (idx === i ? ([fx, ny] as Pt) : p)));
  }

  return (
    <div className="curve_editor_wrap">
      <div
        className="curve_live_bar"
        style={{ left: `${(barX / SVG_W) * 100}%` }}
      />
      <svg
        ref={svgRef}
        className="curve_editor_svg"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        preserveAspectRatio="none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => {
          dragIdx.current = null;
        }}
      >
        <defs>
          <linearGradient id={`fg_${pedal}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <rect
          x={0}
          y={0}
          width={SVG_W}
          height={SVG_H}
          fill="var(--pedal-chart-bg)"
          rx="6"
        />
        {[55, 110, 165].map((v) => (
          <g key={v}>
            <line
              x1={0}
              y1={v * (SVG_H / 220)}
              x2={SVG_W}
              y2={v * (SVG_H / 220)}
              stroke="var(--pedal-grid)"
              strokeWidth="0.5"
            />
            <line
              x1={v * (SVG_W / 300)}
              y1={0}
              x2={v * (SVG_W / 300)}
              y2={SVG_H}
              stroke="var(--pedal-grid)"
              strokeWidth="0.5"
            />
          </g>
        ))}
        <path d={fillData} fill={`url(#fg_${pedal})`} />
        <path
          d={pathData}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {pts.map(([nx, ny], i) => {
          const cx = nx * (SVG_W - PAD * 2) + PAD,
            cy = ny * (SVG_H - PAD * 2) + PAD;
          return (
            <g key={i}>
              <line
                x1={cx}
                y1={PAD}
                x2={cx}
                y2={SVG_H - PAD}
                stroke={color}
                strokeWidth="1"
                strokeDasharray="3,3"
                opacity="0.35"
              />
              <circle
                cx={cx}
                cy={cy}
                r={6}
                fill="var(--bg-secondary)"
                stroke={color}
                strokeWidth="2"
                style={{ cursor: "grab" }}
              />
            </g>
          );
        })}
      </svg>
      <div className="curve_axis_x">
        {["0", "25", "50", "75", "100"].map((v) => (
          <span key={v}>{v}</span>
        ))}
      </div>
    </div>
  );
};

// ─── Calibration Modal ────────────────────────────────────────────────────────
const CalibModal = ({
  cal,
  full,
  onFinish,
  onCancel,
}: {
  cal: CalibrationState;
  /** What the pedal can report at most. */
  full: Range;
  onFinish: () => void;
  onCancel: () => void;
}) => {
  if (!cal.pedal) return null;
  const color = PEDAL_COLORS[cal.pedal];
  const { minRaw: min, maxRaw: max } = cal;
  const span = full.max - full.min || 1;
  return (
    <div className="cal_modal_overlay">
      <div className="cal_modal">
        <div className="cal_modal_header">
          <h2>
            Calibrating{" "}
            <span style={{ color }}>{DEFAULT_LABELS[cal.pedal]}</span>
          </h2>
          <Button
            variant="ghost"
            title="Close"
            onClick={onCancel}
            icon="fi fi-rr-cross"
          />
        </div>
        <p className="cal_modal_desc">
          Fully release the pedal, then press it to the floor a few times.
        </p>
        <div className="cal_range" title="Travel reached so far">
          {min !== null && max !== null && (
            <div
              style={{
                left: `${((min - full.min) / span) * 100}%`,
                width: `${((max - min) / span) * 100}%`,
                background: color,
              }}
            />
          )}
        </div>
        <div className="cal_stats">
          {(
            [
              ["Min RAW", min],
              ["Max RAW", max],
              ["Range", min !== null && max !== null ? max - min : null],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="cal_stat">
              <span>{label}</span>
              <strong>{value ?? "—"}</strong>
            </div>
          ))}
        </div>
        <div className="cal_modal_btns">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onFinish} disabled={min === null}>
            Save Calibration
          </Button>
        </div>
      </div>
    </div>
  );
};

// ─── Pedal Card ───────────────────────────────────────────────────────────────
interface CardProps {
  pedal: PedalName;
  pts: Pt[];
  preset: Preset;
  reversed: boolean;
  dz: Range;
  liveRatio: number;
  liveInput: number;
  isConnected: boolean;
  hidden: boolean;
  label: string;
  calActive: boolean;
  calPedal: PedalName | null;
  configMinMax: { min: number; max: number } | null;
  onPts: (p: Pt[]) => void;
  onPreset: (p: Preset) => void;
  onReverse: (v: boolean) => void;
  onDzChange: (w: "min" | "max", v: number) => void;
  onDzCommit: () => void;
  onCalibrate: () => void;
  onRename: (s: string) => void;
  onHide: () => void;
}

const PRESET_LIST: Preset[] = ["linear", "s-curve", "exp", "log", "custom"];

const PedalCard = (p: CardProps) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.label);
  const [collapsed, setCollapsed] = useState(false);
  const color = PEDAL_COLORS[p.pedal];
  const isCalibrating = p.calActive && p.calPedal === p.pedal;

  if (p.hidden)
    return (
      <div className="pedal_card pedal_card_hidden">
        <div className="pedal_card_header">
          <span className="pedal_dot" style={{ background: color }} />
          <span className="pedal_hidden_label">
            {p.label} <em>(hidden)</em>
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={p.onHide}
            title="Show"
            icon="fi fi-rr-eye"
          />
        </div>
      </div>
    );

  return (
    <div
      className={`pedal_card ${isCalibrating ? "pedal_card_calibrating" : ""} ${collapsed ? "pedal_card_collapsed" : ""}`}
    >
      {/* ── Header ── */}
      <div className="pedal_card_header">
        <span className="pedal_dot" style={{ background: color }} />
        {editing ? (
          <input
            autoFocus
            className="pedal_name_input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              p.onRename(draft || p.label);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                p.onRename(draft || p.label);
                setEditing(false);
              }
              if (e.key === "Escape") setEditing(false);
            }}
          />
        ) : (
          <h3
            onDoubleClick={() => {
              setDraft(p.label);
              setEditing(true);
            }}
            title="Double-click to rename"
          >
            {p.label}
          </h3>
        )}
        <span className="live_pct" style={{ color }}>
          {p.isConnected ? `${Math.round(p.liveRatio * 100)}%` : "—%"}
        </span>
        <div className="card_header_actions">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing(true)}
            title="Rename"
            icon="fi fi-rr-pencil"
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Expand" : "Collapse"}
            icon={`fi fi-rr-angle-${collapsed ? "down" : "up"}`}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={p.onHide}
            title="Hide"
            icon="fi fi-rr-eye-crossed"
          />
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Presets */}
          <div className="preset_bar_label">Output Curves</div>
          <div className="preset_bar">
            {PRESET_LIST.map((pr) => (
              <button
                key={pr}
                title={pr}
                className={`preset_btn ${p.preset === pr ? "active" : ""}`}
                style={p.preset === pr ? { borderColor: color, color } : {}}
                onClick={() => p.onPreset(pr)}
              >
                <PresetIcon preset={pr} />
              </button>
            ))}
          </div>

          {/* Curve editor */}
          <CurveEditor
            pedal={p.pedal}
            pts={p.pts}
            onChange={p.onPts}
            liveRatio={p.liveInput}
          />

          {/* Live bar */}
          <div className="input_bar_track">
            <div
              className="input_bar_fill"
              style={{ width: `${p.liveRatio * 100}%`, background: color }}
            />
          </div>

          {/* Controls row: Reverse + DZ + Calibrate in a tighter layout */}
          <div className="card_bottom_grid">
            <ToggleSwitch
              size="sm"
              label="Reverse"
              checked={p.reversed}
              onToggle={p.onReverse}
            />

            <div className="dz_compact">
              {(["min", "max"] as const).map((side) => (
                <div key={side} className="dz_row">
                  <span className="dz_label">
                    {side === "min" ? "Min DZ" : "Max DZ"}
                  </span>
                  <RangeInput
                    size="sm"
                    label={`${p.label}: ${side} dead zone`}
                    min={0}
                    max={25}
                    value={p.dz[side]}
                    onInput={(v) => p.onDzChange(side, v)}
                    onCommit={p.onDzCommit}
                  />
                  <span className="dz_val">{p.dz[side]}%</span>
                </div>
              ))}
            </div>

            <div className="calibrate_row">
              <Button
                variant="secondary"
                size="sm"
                onClick={p.onCalibrate}
                disabled={!p.isConnected}
              >
                {isCalibrating ? (
                  <>
                    <i className="fi fi-sr-bolt" />
                    Calibrating…
                  </>
                ) : (
                  "Start Calibrating"
                )}
              </Button>
              {p.configMinMax && (
                <div className="cal_debug_row">
                  MIN: {p.configMinMax.min} · MAX: {p.configMinMax.max}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// ─── Status Bar ───────────────────────────────────────────────────────────────
const StatusBar = ({
  connected,
  plugins,
  activeId,
  setActiveId,
  onLoad,
  loading,
  hiddenCount,
  onShowAll,
  isRecording,
  onToggleRecord,
  onShowReadme,
}: {
  connected: boolean;
  plugins: PedalPlugin[];
  activeId: string;
  setActiveId: (s: string) => void;
  onLoad: () => void;
  loading: boolean;
  hiddenCount: number;
  onShowAll: () => void;
  isRecording: boolean;
  onToggleRecord: () => void;
  onShowReadme: () => void;
}) => (
  <div className="pedal_plugin_bar">
    <div className="pedal_status_indicator">
      <div className={`status_dot ${connected ? "connected" : ""}`} />
    </div>
    <Button
      variant="secondary"
      size="sm"
      className={`debug_record_btn ${isRecording ? "recording" : ""}`}
      onClick={onToggleRecord}
      disabled={!connected}
      title={isRecording ? "Stop Recording & Save" : "Record Debug Data"}
    >
      <div className="record_dot" />
      {isRecording ? "Stop Recording" : "Debug Record"}
    </Button>
    <Button variant="secondary" size="sm" onClick={onShowReadme}>
      How to add
    </Button>
    <span className="bar_spacer" />
    <span>Config:</span>
    <Select
      size="sm"
      label="Pedal definition"
      value={activeId}
      options={plugins.map((p) => ({ value: p.id, label: p.name }))}
      onChange={setActiveId}
    />
    <Button variant="tonal" size="sm" onClick={onLoad} disabled={loading}>
      <i className="fi fi-sr-refresh" />
      {loading ? "Loading…" : "Load"}
    </Button>
    {hiddenCount > 0 && (
      <Button variant="secondary" size="sm" onClick={onShowAll}>
        Show all ({hiddenCount} hidden)
      </Button>
    )}
  </div>
);

// ─── Main Page ────────────────────────────────────────────────────────────────
const ZERO = { clutch: 0, brake: 0, throttle: 0 };

export const Pedals = () => {
  const [status, setStatus] = useState<PedalStatus | null>(null);
  const [settings, setSettings] = useState<SavedSettings>(defaultSettings);
  const [telemetry, setTelemetry] = useState<Record<PedalName, number>>(ZERO);
  const [cal, setCal] = useState<CalibrationState>(NO_CALIBRATION);
  const [selected, setSelected] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [readme, setReadme] = useState<string | null>(null);

  const active = status?.active;
  const config = status?.config ?? null;
  const isConnected = status?.connected ?? false;
  const { curves, reversed, deadzones, labels, hidden } = settings;

  const refresh = useCallback(async () => {
    try {
      const next = await native.pedalsStatus();
      setStatus(next);
      setSelected(next.active);
      setSettings(loadSettings(next.active));
    } catch (e) {
      toast.error("Pedals", { description: errorText(e) });
    }
  }, []);

  useEffect(() => {
    const stops = [
      onNative("pedals:connected", () => void refresh()),
      onNative("pedals:disconnected", () => {
        setTelemetry(ZERO);
        setCal(NO_CALIBRATION);
        setIsRecording(false);
        void refresh();
      }),
      onNative("pedals:live", (live) => {
        setTelemetry(live.telemetry);
        setCal((c) => {
          if (!c.pedal || Date.now() < c.ignoreUntil) return c;
          const raw = live.raw[c.pedal];
          const minRaw = Math.min(c.minRaw ?? raw, raw);
          const maxRaw = Math.max(c.maxRaw ?? raw, raw);
          return minRaw === c.minRaw && maxRaw === c.maxRaw
            ? c
            : { ...c, minRaw, maxRaw };
        });
      }),
    ];
    // Asks the backend, so the state is set after the effect has run.
    const timer = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, [refresh]);

  const update = (patch: Partial<SavedSettings>, persist = true) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (active && persist) saveSettings(active, next);
  };

  const writeConfig = async (next: PedalConfig, save: boolean) => {
    await native.pedalsSetConfig(next, save);
    if (save) setStatus((s) => s && { ...s, config: next });
  };

  const handleLoadPlugin = async () => {
    setIsLoading(true);
    try {
      await native.pedalsSelect(selected);
      await refresh();
    } catch (e) {
      toast.error("Load failed", { description: errorText(e) });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDzCommit = async (pedal: PedalName) => {
    if (!config || !active) return;
    const full = settings.calibrated ?? config;
    const inverted =
      status?.plugins.find((p) => p.id === active)?.inverted[pedal] ?? false;
    const range = withDeadzones(
      getRange(full, pedal),
      deadzones[pedal],
      inverted,
    );
    try {
      await writeConfig(withRange(config, pedal, range), true);
      update({ calibrated: full });
      toast.success("Deadzone applied");
    } catch (e) {
      toast.error("Deadzone was not applied", { description: errorText(e) });
    }
  };

  const openCalibration = async (pedal: PedalName) => {
    if (!config || !status?.defaults) {
      toast.error("The calibration of these pedals is not accessible.");
      return;
    }
    try {
      // Full range, so the pedals report unscaled values meanwhile.
      const full = getRange(status.defaults, pedal);
      await writeConfig(withRange(config, pedal, full), false);
      setCal({
        pedal,
        minRaw: null,
        maxRaw: null,
        ignoreUntil: Date.now() + 250,
      });
    } catch (e) {
      toast.error("Calibration failed", { description: errorText(e) });
    }
  };

  const cancelCalibration = async () => {
    setCal(NO_CALIBRATION);
    if (config) await writeConfig(config, false).catch(console.error);
  };

  const finishCalibration = async () => {
    const { pedal, minRaw, maxRaw } = cal;
    if (!config || !pedal || minRaw === null || maxRaw === null) return;
    if (minRaw === maxRaw) {
      toast.warning("The pedal did not move. Press it fully a few times.");
      return;
    }
    const range = { min: minRaw, max: maxRaw };
    setCal(NO_CALIBRATION);
    try {
      await writeConfig(withRange(config, pedal, range), true);
      update({
        calibrated: withRange(settings.calibrated ?? config, pedal, range),
        deadzones: { ...deadzones, [pedal]: { min: 0, max: 0 } },
      });
      toast.success("Calibration saved");
    } catch (e) {
      toast.error("Calibration was not saved", { description: errorText(e) });
      await writeConfig(config, false).catch(console.error);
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

  return (
    <div className="pedals_page">
      <StatusBar
        connected={isConnected}
        plugins={status?.plugins ?? []}
        activeId={selected}
        setActiveId={setSelected}
        onLoad={() => void handleLoadPlugin()}
        loading={isLoading}
        hiddenCount={PEDALS.filter((p) => hidden[p]).length}
        onShowAll={() => update({ hidden: defaultSettings().hidden })}
        isRecording={isRecording}
        onToggleRecord={() => void toggleRecording()}
        onShowReadme={() => {
          native
            .pedalsReadme()
            .then(setReadme)
            .catch((e: unknown) => toast.error(errorText(e)));
        }}
      />
      <p className="pedals_note">
        Curves and Reverse only change the preview here. Games read the pedals
        directly; calibration and dead zones are stored in the pedals if they
        support it.
      </p>
      <div className="pedals_grid">
        {PEDALS.map((pedal) => {
          const travel = telemetry[pedal];
          const input = reversed[pedal] ? 1 - travel : travel;
          return (
            <PedalCard
              key={pedal}
              pedal={pedal}
              pts={curves[pedal]}
              preset={presetOf(curves[pedal])}
              reversed={reversed[pedal]}
              dz={deadzones[pedal]}
              liveRatio={applyCurve(curves[pedal], input)}
              liveInput={input}
              isConnected={isConnected}
              hidden={hidden[pedal]}
              label={labels[pedal]}
              calActive={cal.pedal !== null}
              calPedal={cal.pedal}
              configMinMax={config && getRange(config, pedal)}
              onPts={(pts) => update({ curves: { ...curves, [pedal]: pts } })}
              onPreset={(preset) => {
                if (preset !== "custom")
                  update({ curves: { ...curves, [pedal]: PRESETS[preset] } });
              }}
              onReverse={(v) =>
                update({ reversed: { ...reversed, [pedal]: v } })
              }
              onDzChange={(side, v) =>
                update(
                  {
                    deadzones: {
                      ...deadzones,
                      [pedal]: { ...deadzones[pedal], [side]: v },
                    },
                  },
                  false,
                )
              }
              onDzCommit={() => void handleDzCommit(pedal)}
              onCalibrate={() => void openCalibration(pedal)}
              onRename={(s) => update({ labels: { ...labels, [pedal]: s } })}
              onHide={() =>
                update({ hidden: { ...hidden, [pedal]: !hidden[pedal] } })
              }
            />
          );
        })}
      </div>
      <CalibModal
        cal={cal}
        full={
          cal.pedal && status?.defaults
            ? getRange(status.defaults, cal.pedal)
            : { min: 0, max: 0 }
        }
        onFinish={() => void finishCalibration()}
        onCancel={() => void cancelCalibration()}
      />
      <MarkdownModal
        isOpen={readme !== null}
        onClose={() => setReadme(null)}
        title="Pedal Definitions"
        markdownContent={readme ?? ""}
      />
    </div>
  );
};
