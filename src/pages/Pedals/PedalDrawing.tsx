import type { PedalName } from "@/pedals";

type XY = readonly [number, number];

/** Top and bottom of the plate, measured from the hinge. */
const PLATES: Record<PedalName, XY> = {
  clutch: [-96, -46],
  brake: [-92, -54],
  throttle: [-100, -14],
};
const HINGE: XY = [66, 124];
/** Where the spring is fixed to the floor, and where it holds the lever. */
const ANCHOR: XY = [150, 98];
const ATTACH: XY = [5, -50];
const RELEASED_DEGREES = -17;
const TRAVEL_DEGREES = 33;
const COILS = 10;

/** A pedal from the side. The lever leans and the spring gets shorter. */
export const PedalDrawing = ({
  pedal,
  travel,
}: {
  pedal: PedalName;
  /** 0 to 1 */
  travel: number;
}) => {
  const degrees = RELEASED_DEGREES + travel * TRAVEL_DEGREES;
  const angle = (degrees * Math.PI) / 180;
  const [hx, hy] = HINGE;
  const [bx, by] = ANCHOR;
  const [ax, ay] = ATTACH;
  const x = hx + ax * Math.cos(angle) - ay * Math.sin(angle);
  const y = hy + ax * Math.sin(angle) + ay * Math.cos(angle);
  const length = Math.hypot(x - bx, y - by);
  const [ux, uy] = [(x - bx) / length, (y - by) / length];
  /** A place on the way from the anchor to the lever, or beside it. */
  const at = (along: number, beside = 0) =>
    `${(bx + ux * along - uy * beside).toFixed(1)} ${(by + uy * along + ux * beside).toFixed(1)}`;

  const [from, to] = [28, length - 9];
  const coil = Array.from({ length: COILS + 1 }, (_, i) =>
    at(from + ((to - from) * i) / COILS, i % 2 ? -8 : 8),
  ).join("L");
  const [top, bottom] = PLATES[pedal];

  return (
    <svg className="pedal_drawing" viewBox="0 0 180 146" aria-hidden="true">
      <path className="faint" d="M18 136H166" />
      <path className="faint" d={`M${bx} ${by}V136`} />
      <path className="faint thin" d={`M${at(0)}L${at(length)}`} />
      <path className="coil" d={`M${coil}`} />
      <path className="cylinder" d={`M${at(8)}L${at(26)}`} />
      <circle className="joint" cx={bx} cy={by} r={4.5} />
      <g transform={`translate(${hx} ${hy}) rotate(${degrees.toFixed(2)})`}>
        <path className="lever" d={`M0 0L3 -30L2 ${top + 12}`} />
        <rect
          className="plate"
          x={-13}
          y={top}
          width={11}
          height={bottom - top}
          rx={5}
        />
        <circle className="joint" cx={ax} cy={ay} r={4.5} />
      </g>
      <path
        className="hinge"
        d={`M${hx - 13} 136L${hx - 7} ${hy - 4}H${hx + 7}L${hx + 13} 136`}
      />
      <circle className="joint" cx={hx} cy={hy} r={5} />
    </svg>
  );
};
