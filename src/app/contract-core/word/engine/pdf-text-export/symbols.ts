/**
 * Check boxes and ticks drawn as vector shapes. Contracts put them in their own runs (content
 * control check boxes in MS Gothic or Segoe UI Symbol) and neither bundled family has the glyphs,
 * so they are drawn as lines; the character itself goes in the run's /ActualText.
 */
import { formatNumber } from '@contract-core/pdf-library';
import { strokeColor } from './glyphs';

const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000);

enum Mark {
  None = 'none',
  Check = 'check',
  Cross = 'cross',
}

/** Characters drawn as a box (with a mark inside) or as a bare mark. */
const SHAPES = new Map<string, { box: boolean; mark: Mark }>([
  ['☐', { box: true, mark: Mark.None }],
  ['☑', { box: true, mark: Mark.Check }],
  ['☒', { box: true, mark: Mark.Cross }],
  ['□', { box: true, mark: Mark.None }],
  ['✓', { box: false, mark: Mark.Check }],
  ['✔', { box: false, mark: Mark.Check }],
  ['✗', { box: false, mark: Mark.Cross }],
  ['✘', { box: false, mark: Mark.Cross }],
]);

/** True when every visible character of the text is one this module draws. */
export function isVectorSymbolText(text: string): boolean {
  const chars = Array.from(text).filter(c => c.trim());
  return chars.length > 0 && chars.every(c => SHAPES.has(c));
}

/**
 * The symbols of `text` spread over a piece `width` wide at `x`, sitting on `baseline`, in layout
 * pixels with y downwards.
 */
export function vectorSymbolOps(
  text: string,
  x: number,
  baseline: number,
  width: number,
  size: number,
  color: string
): string {
  const chars = Array.from(text);
  const cell = width / Math.max(chars.length, 1);
  const side = Math.min(size * 0.72, cell * 0.9);
  const line = Math.max(0.75, size * 0.06);
  const ops: string[] = [];
  chars.forEach((c, i) => {
    const shape = SHAPES.get(c);
    if (!shape) return;
    const left = x + i * cell + (cell - side) / 2;
    const top = baseline - side - size * 0.06;
    if (shape.box) ops.push(`${n(left)} ${n(top)} ${n(side)} ${n(side)} re S`);
    const inset = shape.box ? side * 0.2 : 0;
    const l = left + inset;
    const t = top + inset;
    const s = side - inset * 2;
    if (shape.mark === Mark.Check)
      ops.push(
        `${n(l)} ${n(t + s * 0.55)} m ${n(l + s * 0.38)} ${n(t + s)} l ${n(l + s)} ${n(t)} l S`
      );
    else if (shape.mark === Mark.Cross)
      ops.push(
        `${n(l)} ${n(t)} m ${n(l + s)} ${n(t + s)} l ${n(l + s)} ${n(t)} m ${n(l)} ${n(t + s)} l S`
      );
  });
  return ops.length ? `q ${strokeColor(color)} ${n(line)} w 1 J 1 j [] 0 d ${ops.join(' ')} Q` : '';
}
