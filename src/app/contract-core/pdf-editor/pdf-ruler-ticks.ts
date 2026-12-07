import type { RulerTick } from './models/ruler-ticks-ruler-tick.model';

/**
 * Ticks of a ruler in centimetres: millimetres when there is room, otherwise 5 or 10 mm steps.
 * `origin` is where 0 cm sits in px, `cm` how many px one centimetre is, `span` the ruler length.
 */
export function rulerTicks(origin: number, cm: number, span: number): RulerTick[] {
  const mm = cm / 10;
  if (!(mm > 0)) return [];
  const step = mm >= 4 ? 1 : mm >= 2 ? 5 : 10;
  const labelEvery = cm >= 28 ? 1 : cm >= 14 ? 2 : 5;
  const first = Math.ceil(-origin / mm / step) * step + 0;
  const last = Math.floor((span - origin) / mm);
  const ticks: RulerTick[] = [];
  for (let i = first; i <= last; i += step) {
    const major = i % 10 === 0;
    const n = i / 10;
    ticks.push({
      at: Math.round(origin + i * mm) + 0.5,
      major,
      half: !major && i % 5 === 0,
      label: major && n % labelEvery === 0 ? n : null,
    });
  }
  return ticks;
}

/** PDF points to px on a page that is `pagePx` wide for `pagePoints` points. */
export function pointsToPx(points: number, pagePoints: number, pagePx: number): number {
  return pagePoints ? (points / pagePoints) * pagePx : 0;
}

/** Pixels in one centimetre on a page `pagePx` wide whose width is `pagePoints` PDF points. */
export function pxPerCm(pagePx: number, pagePoints: number): number {
  return pagePoints ? (pagePx / pagePoints) * (72 / 2.54) : 0;
}
