import { useRef, useState } from "react";

import { Button, RangeInput, ToggleSwitch } from "@/components/ui";
import type { PedalName, Range } from "@/pedals";

import { applyCurve, movePoint, type Point, presetOf, PRESETS } from "./curve";
import { usePedalTravel } from "./live";

const WIDTH = 560;
const HEIGHT = 350;
const PAD = 18;
const LINES = [0, 0.25, 0.5, 0.75, 1];
const KEY_STEP = 0.02;

const toX = (x: number) => PAD + x * (WIDTH - 2 * PAD);
const toY = (y: number) => HEIGHT - PAD - y * (HEIGHT - 2 * PAD);

const curvePath = (
  points: Point[],
  steps: number,
  x: (v: number) => number,
  y: (v: number) => number,
) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const at = i / steps;
    return `${i ? "L" : "M"}${x(at).toFixed(1)} ${y(applyCurve(points, at)).toFixed(1)}`;
  }).join("");

/** Input and output right now. Renders with every value of the pedals. */
const LivePoint = ({
  pedal,
  points,
  isReversed,
}: {
  pedal: PedalName;
  points: Point[];
  isReversed: boolean;
}) => {
  const travel = usePedalTravel(pedal);
  const input = isReversed ? 1 - travel : travel;
  const [x, y] = [toX(input), toY(applyCurve(points, input))];
  return (
    <>
      <path className="guide" d={`M${x} ${HEIGHT - PAD}V${y}H${PAD}`} />
      <circle className="live" cx={x} cy={y} r={9} />
    </>
  );
};

const LiveOutput = ({
  pedal,
  points,
  isReversed,
  children,
}: {
  pedal: PedalName;
  points: Point[];
  isReversed: boolean;
  children: (output: number) => React.ReactNode;
}) => {
  const travel = usePedalTravel(pedal);
  return children(applyCurve(points, isReversed ? 1 - travel : travel));
};

const CurveEditor = ({
  label,
  points,
  onChange,
  children,
}: {
  label: string;
  points: Point[];
  onChange: (points: Point[]) => void;
  children: React.ReactNode;
}) => {
  const svg = useRef<SVGSVGElement>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const line = curvePath(points, 80, toX, toY);

  const drag = (e: React.PointerEvent) => {
    if (dragged === null || !svg.current) return;
    const r = svg.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * WIDTH;
    const y = ((e.clientY - r.top) / r.height) * HEIGHT;
    onChange(
      movePoint(
        points,
        dragged,
        (x - PAD) / (WIDTH - 2 * PAD),
        1 - (y - PAD) / (HEIGHT - 2 * PAD),
      ),
    );
  };

  return (
    <svg
      ref={svg}
      className="pedal_curve"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      onPointerMove={drag}
      onLostPointerCapture={() => setDragged(null)}
    >
      {LINES.map((v) => (
        <path
          key={v}
          className="grid"
          d={`M${toX(v)} ${PAD}V${HEIGHT - PAD}M${PAD} ${toY(v)}H${WIDTH - PAD}`}
        />
      ))}
      <path
        className="area"
        d={`${line}L${toX(1)} ${HEIGHT - PAD}L${toX(0)} ${HEIGHT - PAD}Z`}
      />
      <path className="line" d={line} />
      {children}
      {points.map(([x, y], i) => (
        <circle
          key={i}
          className="point"
          cx={toX(x)}
          cy={toY(y)}
          r={12}
          tabIndex={0}
          role="slider"
          aria-label={`${label}: output at ${Math.round(x * 100)}%`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(y * 100)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            svg.current?.setPointerCapture(e.pointerId);
            setDragged(i);
          }}
          onKeyDown={(e) => {
            const step = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[e.key];
            if (!step) return;
            e.preventDefault();
            onChange(movePoint(points, i, x, y + step));
          }}
        />
      ))}
    </svg>
  );
};

const PresetPicker = ({
  points,
  onChange,
}: {
  points: Point[];
  onChange: (points: Point[]) => void;
}) => {
  const current = presetOf(points);
  const picture = (p: Point[]) => (
    <svg viewBox="0 0 28 24" aria-hidden="true">
      <path
        d={curvePath(
          p,
          16,
          (v) => 3 + v * 22,
          (v) => 21 - v * 18,
        )}
      />
    </svg>
  );
  return (
    <div className="pedal_presets">
      {Object.entries(PRESETS).map(([name, preset]) => (
        <button
          key={name}
          type="button"
          title={name}
          aria-label={name}
          aria-pressed={name === current}
          onClick={() => onChange(preset)}
        >
          {picture(preset)}
        </button>
      ))}
      <button
        type="button"
        disabled
        title="Your own curve: drag a point"
        aria-label="Custom"
        aria-pressed={current === null}
      >
        {picture(points)}
      </button>
    </div>
  );
};

export interface PedalCardProps {
  pedal: PedalName;
  label: string;
  points: Point[];
  isReversed: boolean;
  deadzone: Range;
  isConnected: boolean;
  /** The device has no such pedal yet. */
  isMissing: boolean;
  onPoints: (points: Point[]) => void;
  onReverse: (on: boolean) => void;
  /** While dragging */
  onDeadzone: (deadzone: Range) => void;
  onDeadzoneDone: (deadzone: Range) => void;
  onCalibrate: () => void;
  onRename: (label: string) => void;
  onHide: () => void;
}

export const PedalCard = ({
  pedal,
  label,
  points,
  isReversed,
  deadzone,
  isConnected,
  isMissing,
  ...on
}: PedalCardProps) => {
  const [draft, setDraft] = useState<string | null>(null);
  const isCancelled = useRef(false);
  const live = { pedal, points, isReversed };

  return (
    <section className={`pedal_card ${pedal}`}>
      <header>
        {draft === null ? (
          <h2 title={label}>{label}</h2>
        ) : (
          <input
            type="text"
            aria-label="Name of the pedal"
            autoFocus
            value={draft}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (!isCancelled.current) on.onRename(draft.trim());
              setDraft(null);
            }}
            onKeyDown={(e) => {
              isCancelled.current = e.key === "Escape";
              if (e.key === "Enter" || e.key === "Escape")
                e.currentTarget.blur();
            }}
          />
        )}
        {isMissing ? (
          <span className="pedal_chip">Not set up</span>
        ) : (
          <strong className="pedal_percent">
            {isConnected ? (
              <LiveOutput {...live}>
                {(output) => `${Math.round(output * 100)}%`}
              </LiveOutput>
            ) : (
              "-"
            )}
          </strong>
        )}
      </header>

      <CurveEditor label={label} points={points} onChange={on.onPoints}>
        {isConnected && !isMissing && <LivePoint {...live} />}
      </CurveEditor>
      <div className="pedal_level">
        {isConnected && !isMissing && (
          <LiveOutput {...live}>
            {(output) => <i style={{ width: `${output * 100}%` }} />}
          </LiveOutput>
        )}
      </div>
      <PresetPicker points={points} onChange={on.onPoints} />

      {(["min", "max"] as const).map((side) => (
        <div key={side} className="pedal_deadzone">
          <span>{side === "min" ? "Min deadzone" : "Max deadzone"}</span>
          <RangeInput
            size="sm"
            label={`${label}: ${side} deadzone`}
            min={0}
            max={25}
            value={deadzone[side]}
            disabled={!isConnected || isMissing}
            onInput={(v) => on.onDeadzone({ ...deadzone, [side]: v })}
            onCommit={(v) => on.onDeadzoneDone({ ...deadzone, [side]: v })}
          />
          <output>{deadzone[side]}%</output>
        </div>
      ))}

      <footer>
        <ToggleSwitch
          size="sm"
          label="Reverse"
          checked={isReversed}
          onToggle={on.onReverse}
        />
        <Button
          variant="secondary"
          size="sm"
          disabled={!isConnected}
          onClick={on.onCalibrate}
        >
          {isMissing ? "Set up" : "Calibrate"}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            isCancelled.current = false;
            setDraft(label);
          }}
        >
          Rename
        </Button>
        <Button variant="secondary" size="sm" onClick={on.onHide}>
          Hide
        </Button>
      </footer>
    </section>
  );
};
