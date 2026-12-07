/** The ruler's arithmetic, free of the page: the quarter-centimetre grid, indent drags, tab stops and tick marks. */
import type { ParagraphFormat } from './editor';
import { TWIPS_PER_CM } from './page-setup';
import type { TabStop } from './styles';
import { IndentMarker } from './ruler.enum';

/** Word's ruler steps: a quarter of a centimetre. */
export const RULER_STEP = TWIPS_PER_CM / 4;

/** The narrowest text a ruler drag leaves between the indents. */
export const MIN_TEXT = Math.round(TWIPS_PER_CM / 2);

/** A length in twips on Word's quarter-centimetre grid, or to the twip with `free` (Alt held). */
export function snapTwips(twips: number, free = false): number {
  return free ? Math.round(twips) : Math.round(Math.round(twips / RULER_STEP) * RULER_STEP);
}

/**
 * What dragging one indent marker to `at` writes, as Word's ruler does: the first-line triangle
 * moves the first line alone; the hanging triangle moves the other lines and leaves the first line
 * where it is; the start box moves both; the end triangle moves the end indent. `at` is twips from
 * the box's start edge (from its end edge for the end marker). Null when nothing changes.
 */
export function dragIndents(
  marker: IndentMarker,
  at: number,
  cur: Indents,
  boxTwips: number
): Partial<ParagraphFormat> | null {
  const firstAbs = cur.start + cur.firstLine;
  const room = (lead: number) => Math.max(0, Math.min(lead, boxTwips - cur.end - MIN_TEXT));
  let next: Indents;
  switch (marker) {
    case IndentMarker.First:
      next = { ...cur, firstLine: room(at) - cur.start };
      break;
    case IndentMarker.Hanging: {
      const start = room(at);
      next = { ...cur, start, firstLine: firstAbs - start };
      break;
    }
    case IndentMarker.Start: {
      // The first line moves with the box, so neither line may pass the edge or the end indent.
      const lo = Math.max(0, -cur.firstLine);
      const hi = boxTwips - cur.end - MIN_TEXT - Math.max(0, cur.firstLine);
      next = { ...cur, start: Math.max(lo, Math.min(at, hi)) };
      break;
    }
    case IndentMarker.End:
      next = {
        ...cur,
        end: Math.max(0, Math.min(at, boxTwips - Math.max(cur.start, firstAbs) - MIN_TEXT)),
      };
      break;
  }
  const out: Partial<ParagraphFormat> = {};
  if (next.start !== cur.start) out.start = next.start;
  if (next.end !== cur.end) out.end = next.end;
  if (next.firstLine !== cur.firstLine) out.firstLine = next.firstLine;
  return Object.keys(out).length ? out : null;
}

/** The tab stops after one is added at `pos` (an existing stop there is replaced), sorted. */
export function withTab(tabs: TabStop[], stop: TabStop): TabStop[] {
  return [...tabs.filter(s => s.pos !== stop.pos), stop].sort((a, b) => a.pos - b.pos);
}

export interface Tick {
  /** Page pixels. */
  x: number;
  /** Whole centimetres from the start edge; null for the quarter and half marks. */
  label: number | null;
  half: boolean;
}

/** Quarter-centimetre marks across the page, counted outwards both ways from `origin` (page px). */
export function rulerTicks(origin: number, pageWidth: number): Tick[] {
  const step = RULER_STEP / TWIPS_PER_PX;
  const out: Tick[] = [];
  const first = Math.ceil(-origin / step);
  const last = Math.floor((pageWidth - origin) / step);
  for (let k = first; k <= last; k++) {
    if (k === 0) continue;
    const n = Math.abs(k);
    out.push({ x: origin + k * step, label: n % 4 === 0 ? n / 4 : null, half: n % 4 === 2 });
  }
  return out;
}

/** Twips in a CSS pixel at 100% zoom. */
export const TWIPS_PER_PX = 15;

/** The page's left and right margins and its width, in twips. */
export interface PageMargins {
  left: number;
  right: number;
  width: number;
}

export type MarginSide = 'left' | 'right';

/** The narrowest text column a margin drag leaves on the page. */
export const MIN_PAGE_TEXT = 1440;

/** The margin on `side` after dragging it to `at` twips from its page edge; null when it does not change. */
export function dragMargin(side: MarginSide, at: number, cur: PageMargins): number | null {
  const other = side === 'left' ? cur.right : cur.left;
  const next = Math.max(0, Math.min(Math.round(at), cur.width - other - MIN_PAGE_TEXT));
  return next === cur[side] ? null : next;
}

export interface Indents {
  start: number;
  end: number;
  firstLine: number;
}
