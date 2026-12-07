import { ShapeType } from '../../enums/shape-type.enum';
import type { ShapeStyle } from '../../models/objects-shape-style.model';
import type { AdjustHandle } from '../../models/shapes-adjust-handle.model';

const FULL = 100000;
const ss = (w: number, h: number): number => Math.min(w, h);
const half = (): number => 50000;
const wide = (w: number, h: number): number => (FULL * w) / ss(w, h);
const tall = (w: number, h: number): number => (FULL * h) / ss(w, h);

/** Corner radius as a share of the shorter side: rounded rectangles. */
const corner = (fallback = 16667): AdjustHandle => ({
  key: 'adj',
  fallback,
  at: (w, h, get) => [Math.min((ss(w, h) * get('adj')) / FULL, ss(w, h) / 2), 0],
  to: (x, _y, w, h) => (x / ss(w, h)) * FULL,
  max: half,
});

/** A distance from the left edge, as a share of the shorter side. */
const inset = (fallback: number, max: AdjustHandle['max'] = half): AdjustHandle => ({
  key: 'adj',
  fallback,
  at: (w, h, get) => [(ss(w, h) * get('adj')) / FULL, 0],
  to: (x, _y, w, h) => (x / ss(w, h)) * FULL,
  max,
});

const ring = (key: string): AdjustHandle => ({
  key,
  fallback: 25000,
  at: (w, h, get) => [(ss(w, h) * get(key)) / FULL, h / 2],
  to: (x, _y, w, h) => (x / ss(w, h)) * FULL,
  max: half,
});

/** Shaft thickness of a horizontal arrow, as a share of its height. */
const shaftAcross = (flip: boolean): AdjustHandle => ({
  key: 'adj1',
  fallback: 50000,
  at: (w, h, get) => {
    const head = (ss(w, h) * get('adj2')) / FULL;
    return [flip ? head : w - head, h / 2 - (h * get('adj1')) / FULL / 2];
  },
  to: (_x, y, _w, h) => ((h - 2 * y) / h) * FULL,
  max: () => FULL,
});

/** Head length of a horizontal arrow, as a share of the shorter side. */
const headAcross = (flip: boolean): AdjustHandle => ({
  key: 'adj2',
  fallback: 50000,
  at: (w, h, get) => {
    const head = (ss(w, h) * get('adj2')) / FULL;
    return [flip ? head : w - head, 0];
  },
  to: (x, _y, w, h) => ((flip ? x : w - x) / ss(w, h)) * FULL,
  max: wide,
});

const shaftDown = (flip: boolean): AdjustHandle => ({
  key: 'adj1',
  fallback: 50000,
  at: (w, h, get) => {
    const head = (ss(w, h) * get('adj2')) / FULL;
    return [w / 2 + (w * get('adj1')) / FULL / 2, flip ? h - head : head];
  },
  to: (x, _y, w) => ((2 * (x - w / 2)) / w) * FULL,
  max: () => FULL,
});

const headDown = (flip: boolean): AdjustHandle => ({
  key: 'adj2',
  fallback: 50000,
  at: (w, h, get) => {
    const head = (ss(w, h) * get('adj2')) / FULL;
    return [0, flip ? h - head : head];
  },
  to: (_x, y, w, h) => ((flip ? h - y : y) / ss(w, h)) * FULL,
  max: tall,
});

const TABLE: Readonly<Record<string, readonly AdjustHandle[]>> = {
  roundRect: [corner()],
  flowChartAlternateProcess: [corner()],
  triangle: [
    {
      key: 'adj',
      fallback: 50000,
      at: (w, _h, get) => [(w * get('adj')) / FULL, 0],
      to: (x, _y, w) => (x / w) * FULL,
      max: () => FULL,
    },
  ],
  parallelogram: [inset(25000, wide)],
  trapezoid: [inset(25000, wide)],
  hexagon: [inset(25000, wide)],
  octagon: [inset(29289)],
  plus: [inset(25000)],
  homePlate: [
    {
      key: 'adj',
      fallback: 50000,
      at: (w, h, get) => [w - (ss(w, h) * get('adj')) / FULL, 0],
      to: (x, _y, w, h) => ((w - x) / ss(w, h)) * FULL,
      max: wide,
    },
  ],
  chevron: [
    {
      key: 'adj',
      fallback: 50000,
      at: (w, h, get) => [(ss(w, h) * get('adj')) / FULL, h / 2],
      to: (x, _y, w, h) => (x / ss(w, h)) * FULL,
      max: wide,
    },
  ],
  rightArrow: [shaftAcross(false), headAcross(false)],
  leftArrow: [shaftAcross(true), headAcross(true)],
  upArrow: [shaftDown(false), headDown(false)],
  downArrow: [shaftDown(true), headDown(true)],
  leftRightArrow: [
    {
      key: 'adj1',
      fallback: 50000,
      at: (w, h, get) => [w / 2, h / 2 - (h * get('adj1')) / FULL / 2],
      to: (_x, y, _w, h) => ((h - 2 * y) / h) * FULL,
      max: () => FULL,
    },
    {
      key: 'adj2',
      fallback: 50000,
      at: (w, h, get) => [(ss(w, h) * get('adj2')) / FULL, 0],
      to: (x, _y, w, h) => (x / ss(w, h)) * FULL,
      max: (w, h) => (FULL * w) / 2 / ss(w, h),
    },
  ],
  donut: [ring('adj')],
  blockArc: [ring('adj3')],
};

const ROUNDED: readonly AdjustHandle[] = [corner(18000)];

/** The adjust handles of a shape; none for shapes that have nothing to adjust. */
export function adjustHandles(style: ShapeStyle): readonly AdjustHandle[] {
  if (style.preset) return TABLE[style.preset] ?? [];
  return style.type === ShapeType.Rounded ? ROUNDED : [];
}

/** The value of an adjust key on a shape (the handle's default when never changed). */
export function adjustValue(style: ShapeStyle, handle: AdjustHandle): number {
  return style.adjust?.[handle.key] ?? handle.fallback;
}

/** Where the handle shows in a w x h box, following the shape's flips. */
export function handlePosition(
  style: ShapeStyle,
  handle: AdjustHandle,
  w: number,
  h: number
): readonly [number, number] {
  const siblings = adjustHandles(style);
  const get = (key: string): number =>
    style.adjust?.[key] ?? siblings.find(s => s.key === key)?.fallback ?? handle.fallback;
  const [x, y] = handle.at(w, h, get);
  return [style.flipH ? w - x : x, style.flipV ? h - y : y];
}

/** The style with the handle dragged to (x, y) of the box as shown; the value stays in range. */
export function dragHandle(
  style: ShapeStyle,
  handle: AdjustHandle,
  x: number,
  y: number,
  w: number,
  h: number
): ShapeStyle {
  const px = style.flipH ? w - x : x;
  const py = style.flipV ? h - y : y;
  const value = Math.min(
    Math.max(0, Math.round(handle.to(px, py, w, h))),
    Math.floor(handle.max(w, h))
  );
  return { ...style, adjust: { ...style.adjust, [handle.key]: value } };
}
