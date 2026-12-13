/** Output curves. Points go from the released to the pressed pedal, 0 to 1. */
export type Point = [x: number, y: number];

export const PRESETS: Record<string, Point[]> = {
  Linear: [
    [0, 0],
    [0.25, 0.25],
    [0.5, 0.5],
    [0.75, 0.75],
    [1, 1],
  ],
  "S-curve": [
    [0, 0],
    [0.25, 0.15],
    [0.5, 0.5],
    [0.75, 0.85],
    [1, 1],
  ],
  "Soft start": [
    [0, 0],
    [0.25, 0.08],
    [0.5, 0.28],
    [0.75, 0.62],
    [1, 1],
  ],
  "Fast start": [
    [0, 0],
    [0.25, 0.38],
    [0.5, 0.72],
    [0.75, 0.92],
    [1, 1],
  ],
};

const isSame = (a: Point[], b: Point[]) =>
  a.length === b.length &&
  a.every(
    ([x, y], i) => Math.abs(x - b[i][0]) < 1e-6 && Math.abs(y - b[i][1]) < 1e-6,
  );

/** The name of the preset a curve equals, or null. */
export const presetOf = (points: Point[]): string | null =>
  Object.entries(PRESETS).find(([, p]) => isSame(p, points))?.[0] ?? null;

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

/**
 * A smooth line through all points that never goes back down between them.
 * Drawing and output use the same function, so they always agree.
 */
export function applyCurve(points: Point[], x: number): number {
  const last = points.length - 1;
  const slopes = points
    .slice(1)
    .map(([px, py], i) => (py - points[i][1]) / (px - points[i][0]));
  const tangent = (i: number) => {
    if (i === 0) return slopes[0];
    if (i === last) return slopes[last - 1];
    const [a, b] = [slopes[i - 1], slopes[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  let i = 0;
  while (i < last - 1 && x > points[i + 1][0]) i++;
  const [x0, y0] = points[i];
  const [x1, y1] = points[i + 1];
  const h = x1 - x0;
  const t = clamp((x - x0) / h);
  const [t2, t3] = [t * t, t * t * t];
  return clamp(
    (2 * t3 - 3 * t2 + 1) * y0 +
      (t3 - 2 * t2 + t) * h * tangent(i) +
      (-2 * t3 + 3 * t2) * y1 +
      (t3 - t2) * h * tangent(i + 1),
  );
}

/** Moves a point, but never past its neighbors. The ends only go up and down. */
export function movePoint(
  points: Point[],
  index: number,
  x: number,
  y: number,
): Point[] {
  const last = points.length - 1;
  const gap = 0.03;
  const moved: Point = [
    index === 0 || index === last
      ? points[index][0]
      : clamp(x, points[index - 1][0] + gap, points[index + 1][0] - gap),
    clamp(
      y,
      index === 0 ? 0 : points[index - 1][1],
      index === last ? 1 : points[index + 1][1],
    ),
  ];
  return points.map((p, i) => (i === index ? moved : p));
}
