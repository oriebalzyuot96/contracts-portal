import type { Draw, FontSpec } from './layout';

/**
 * Whether counting `offset` more lines before them leaves the same lines numbered in every
 * section: only when each section's countBy divides the offset.
 */
export function lineShiftFits(sects: readonly { lnNum: { by: number } | null }[], offset: number): boolean {
  return sects.every(s => !s.lnNum || offset % s.lnNum.by === 0);
}

/**
 * The body draws of a page with the numbers counted on from its start moved on by `offset`, or
 * null when it has none. Numbers after a restart of the count on the page stay. A number keeps its
 * line and the margin edge facing the text.
 */
export function shiftLineNumbers(
  draws: readonly Draw[],
  offset: number,
  width: (text: string, font: FontSpec) => number
): Draw[] | null {
  let out: Draw[] | null = null;
  for (let i = 0; i < draws.length; i++) {
    const d = draws[i];
    if (d.t !== 'num' || d.seg) continue;
    out ??= draws.slice();
    const text = String(Number(d.text) + offset);
    const w = width(text, d.font);
    out[i] = { ...d, text, w, x: d.rtl ? d.x : d.x + d.w - w };
  }
  return out;
}
