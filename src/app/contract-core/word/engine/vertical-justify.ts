import type { Draw } from './layout';

const bottomOf = (d: Draw) => (d.t === 'line' ? d.y + d.line.height : d.t === 'rect' ? d.y + d.h : d.y);

/**
 * Vertically justified page text (w:vAlign "both", 17.18.101): the space left at the foot of the
 * page is shared out between the paragraphs, so the first line stays at the top margin and the last
 * one reaches the bottom. Lines of one paragraph, and the cells of one table row, move together.
 * `shift` moves one draw down by `dy`.
 */
export function justifyBody(body: readonly Draw[], free: number, shift: (d: Draw, dy: number) => Draw): Draw[] {
  const order = body.map((d, i) => ({ d, i })).sort((a, b) => a.d.y - b.d.y || a.i - b.i);
  const band = new Array<number>(body.length).fill(0);
  let bands = 0;
  let para: unknown = null;
  let reach = -Infinity;
  for (const { d, i } of order) {
    const starts = d.t === 'line' && d.para !== para && d.y >= reach - 0.5;
    if (starts && reach > -Infinity) bands++;
    if (d.t === 'line') para = d.para;
    band[i] = bands;
    reach = Math.max(reach, bottomOf(d));
  }
  if (!bands || free <= 0) return body.slice();
  const step = free / bands;
  return body.map((d, i) => (band[i] ? shift(d, band[i] * step) : d));
}
