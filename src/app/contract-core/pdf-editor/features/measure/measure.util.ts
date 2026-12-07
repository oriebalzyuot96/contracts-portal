import { MeasureMode } from '../../enums/measure-mode.enum';
import { MeasureUnit } from '../../enums/measure-unit.enum';
import type { MeasurePoint, MeasureReading, MeasureScale } from '../../types/measure.types';
import { SNAP_RADIUS_POINTS } from '../../constants/measure.constants';
import type { ScreenBox } from '../../models/measure-screen-box.model';
import type { PageExtent } from '../../models/measure-page-extent.model';

const POINTS_PER_INCH = 72;
const MM_PER_INCH = 25.4;

/** How many points of paper make one of the unit. */
export const POINTS_PER_UNIT: Readonly<Record<MeasureUnit, number>> = {
  [MeasureUnit.Millimetre]: POINTS_PER_INCH / MM_PER_INCH,
  [MeasureUnit.Centimetre]: POINTS_PER_INCH / (MM_PER_INCH / 10),
  [MeasureUnit.Metre]: POINTS_PER_INCH / (MM_PER_INCH / 1000),
  [MeasureUnit.Inch]: POINTS_PER_INCH,
  [MeasureUnit.Point]: 1,
};

const AXIS_TOLERANCE = 0.12;

export function distance(a: MeasurePoint, b: MeasurePoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** The length of the path through the points, in points. */
export function pathLength(points: readonly MeasurePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** The two sides of the rectangle with these opposite corners, in points. */
export function rectSides(a: MeasurePoint, b: MeasurePoint): readonly [number, number] {
  return [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
}

/**
 * A length on the page in points, as the unit it stands for. `userUnit` is the page's /UserUnit
 * (1/72 inch by default; larger for oversize sheets) and `scale` the drawing's scale.
 */
export function lengthInUnit(
  points: number,
  unit: MeasureUnit,
  userUnit = 1,
  scale: MeasureScale | null = null
): number {
  return (points * userUnit * (scale?.ratio ?? 1)) / POINTS_PER_UNIT[unit];
}

export function areaInUnit(
  squarePoints: number,
  unit: MeasureUnit,
  userUnit = 1,
  scale: MeasureScale | null = null
): number {
  const factor = userUnit * (scale?.ratio ?? 1);
  return (squarePoints * factor * factor) / POINTS_PER_UNIT[unit] ** 2;
}

/** The scale where a line of `paperPoints` on the page is `real` long in `unit`; null if unusable. */
export function scaleFromKnownLength(
  paperPoints: number,
  real: number,
  unit: MeasureUnit,
  userUnit = 1
): MeasureScale | null {
  if (!(paperPoints > 0) || !(real > 0) || !Number.isFinite(real)) return null;
  return { ratio: (real * POINTS_PER_UNIT[unit]) / (paperPoints * userUnit) };
}

/** The measurement a set of points makes in a mode, worked out in the unit; null while incomplete. */
export function readingOf(
  mode: MeasureMode,
  points: readonly MeasurePoint[],
  unit: MeasureUnit,
  userUnit: number,
  scale: MeasureScale | null
): MeasureReading | null {
  if (points.length < 2) return null;
  if (mode === MeasureMode.Area) {
    const [w, h] = rectSides(points[0], points[points.length - 1]);
    return {
      mode,
      unit,
      length: null,
      sides: [lengthInUnit(w, unit, userUnit, scale), lengthInUnit(h, unit, userUnit, scale)],
      area: areaInUnit(w * h, unit, userUnit, scale),
    };
  }
  return {
    mode,
    unit,
    length: lengthInUnit(pathLength(points), unit, userUnit, scale),
    sides: null,
    area: null,
  };
}

/** The decimals a value in the unit is shown with. */
export function decimalsOf(unit: MeasureUnit): number {
  return unit === MeasureUnit.Millimetre || unit === MeasureUnit.Point ? 1 : 2;
}

/** A number for the readout, in Latin digits so it reads the same in both languages. */
export function formatMeasure(value: number, unit: MeasureUnit, lang: string): string {
  const locale = lang.startsWith('ar') ? 'ar-SA-u-nu-latn' : 'en-GB';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimalsOf(unit),
    maximumFractionDigits: decimalsOf(unit),
  }).format(value);
}

const ARABIC_INDIC_ZERO = 0x0660;
const EASTERN_ARABIC_ZERO = 0x06f0;

/** A positive number typed with Latin or Arabic digits and either decimal mark; null if not one. */
export function parseDecimal(text: string): number | null {
  const latin = text
    .replace(/[٠-٩۰-۹]/g, digit => {
      const code = digit.charCodeAt(0);
      return String(code - (code >= EASTERN_ARABIC_ZERO ? EASTERN_ARABIC_ZERO : ARABIC_INDIC_ZERO));
    })
    .replace(/[٫,]/g, '.')
    .trim();
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(latin)) return null;
  const value = Number(latin);
  return value > 0 && Number.isFinite(value) ? value : null;
}

/** The candidate nearest to the point within the radius; the point itself when none is near. */
export function snapToNearest(
  point: MeasurePoint,
  candidates: readonly MeasurePoint[],
  radius = SNAP_RADIUS_POINTS
): MeasurePoint {
  let best = point;
  let bestDistance = radius;
  for (const candidate of candidates) {
    const d = distance(point, candidate);
    if (d <= bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

/** Pulls the point onto the horizontal or vertical line through the previous one when nearly on it. */
export function snapToAxis(from: MeasurePoint, point: MeasurePoint): MeasurePoint {
  const dx = Math.abs(point.x - from.x);
  const dy = Math.abs(point.y - from.y);
  if (dy <= dx * AXIS_TOLERANCE) return { x: point.x, y: from.y };
  if (dx <= dy * AXIS_TOLERANCE) return { x: from.x, y: point.y };
  return point;
}

/** The corners of text runs, where a measurement most often starts or ends. */
export function textEndPoints(
  runs: readonly { x: number; y: number; width: number; height: number }[]
): MeasurePoint[] {
  return runs.flatMap(run => [
    { x: run.x, y: run.y },
    { x: run.x + run.width, y: run.y },
    { x: run.x, y: run.y + run.height },
    { x: run.x + run.width, y: run.y + run.height },
  ]);
}

/** The page point under a screen position, given the box the page is drawn in. */
export function pagePointAt(
  clientX: number,
  clientY: number,
  box: ScreenBox,
  size: PageExtent
): MeasurePoint {
  return {
    x: ((clientX - box.left) / box.width) * size.width,
    y: ((clientY - box.top) / box.height) * size.height,
  };
}

/** The screen position of a page point, given the box the page is drawn in. */
export function clientPointOf(point: MeasurePoint, box: ScreenBox, size: PageExtent): MeasurePoint {
  return {
    x: box.left + (point.x / size.width) * box.width,
    y: box.top + (point.y / size.height) * box.height,
  };
}

/** The size of a reading as text, such as `12.30 cm`, `96.00 cm²` (area) or `8.0 × 12.0 cm` (sides). */
export function readingText(reading: MeasureReading, lang: string): string {
  const number = (value: number): string => formatMeasure(value, reading.unit, lang);
  if (reading.area !== null) return `${number(reading.area)} ${reading.unit}²`;
  return `${number(reading.length ?? 0)} ${reading.unit}`;
}

/** The sides of an area reading, such as `8.0 × 12.0 cm`; empty for a length. */
export function sidesText(reading: MeasureReading, lang: string): string {
  if (!reading.sides) return '';
  const [w, h] = reading.sides.map(side => formatMeasure(side, reading.unit, lang));
  return `${w} × ${h} ${reading.unit}`;
}

/** A scale as `1 : 100` (or `2 : 1` when the drawing is enlarged). */
export function formatRatio(ratio: number): string {
  const trim = (value: number): string => String(Number(value.toFixed(2)));
  return ratio >= 1 ? `1 : ${trim(ratio)}` : `${trim(1 / ratio)} : 1`;
}
