/** Anchoring floating objects to a character: where that character stands on its page, from the drawn lines. */
import { inlineLength, type Paragraph } from './model';
import type { Mover } from './object-drag-geometry';
import type { ObjectTools } from './object-tools';

/** The paragraph offset an inline at `index` stands at. */
export function offsetBefore(para: Paragraph, index: number): number {
  return para.inlines.slice(0, index).reduce((n, i) => n + inlineLength(i), 0);
}

/**
 * The character at paragraph offset `off` on its page, in unscaled page pixels: its starting edge and the top of its line.
 * Null when no drawn line of the paragraph holds the offset.
 */
export function characterSpot(
  pages: HTMLElement,
  pid: number,
  off: number,
  pageEl: HTMLElement,
  scale: number
): { x: number; top: number } | null {
  const page = pageEl.getBoundingClientRect();
  for (const line of pages.querySelectorAll<HTMLElement>(`.dx-line[data-p="${pid}"]:not([data-story])`)) {
    const segs = Array.from(line.querySelectorAll<HTMLElement>('[data-s]'));
    const first = segs.length ? Number(segs[0].dataset['s']) : 0;
    const last = segs.length ? Number(segs[segs.length - 1].dataset['e']) : 0;
    if (off < first || off > last) continue;
    const box = line.getBoundingClientRect();
    const starts = segs.find(s => Number(s.dataset['s']) === off);
    const ends = starts ? null : segs.find(s => Number(s.dataset['e']) === off);
    const rtl = line.dir === 'rtl';
    const seg = (starts ?? ends)?.getBoundingClientRect();
    const edge = seg ? (starts ? (rtl ? seg.right : seg.left) : rtl ? seg.left : seg.right) : box.left;
    return { x: (edge - page.left) / scale, top: (box.top - page.top) / scale };
  }
  return null;
}

/** Anchors the objects to the characters they stand at; each keeps its place on the page now and then follows that character. */
export function anchorToCharacter(t: ObjectTools, movers: Mover[]): void {
  const scale = t.host.scale();
  const spots = movers.map(m =>
    characterSpot(t.host.pages, m.r.pid, offsetBefore(t.ed.para(m.r.pid), m.r.index), m.b.pageEl, scale)
  );
  if (spots.some(s => !s)) return;
  t.ed.beginObjectEdit();
  movers.forEach((m, i) => t.ed.anchorObjectToCharacter(m.r, m.b.x - spots[i]!.x, m.b.y - spots[i]!.top));
  t.draw();
  t.host.changed();
}
