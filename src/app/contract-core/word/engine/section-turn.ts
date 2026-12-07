import type { Draw, Page, Rotation } from './layout';

/** The real page of a section whose text runs vertically, and which way it turns. */
export interface TurnBox {
  rot: Rotation;
  w: number;
  h: number;
}

/** The page geometry a section needs to be laid out turned. */
interface SectGeometry {
  w: number;
  h: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  colW: number[];
  colGap: number[];
  textDir: string | null;
  turn?: TurnBox;
}

/** w:textDirection of a section that turns its text (17.6.20), transitional and strict names. */
const SECTION_TURNS: Record<string, Rotation> = { tbRl: 90, tbRlV: 90, tb: 90, btLr: -90, lr: -90 };

/**
 * A section with vertical text is laid out on the page turned on its side, then every draw is
 * turned back onto the real page: for tbRl the lines run down the page and stack from the right,
 * for btLr they run up and stack from the left. The margins turn with the page.
 */
export function turnedSection<S extends SectGeometry>(s: S): S {
  const rot = s.textDir ? SECTION_TURNS[s.textDir] : undefined;
  if (!rot) return s;
  const margins =
    rot === 90
      ? { top: s.right, right: s.bottom, bottom: s.left, left: s.top }
      : { top: s.left, right: s.top, bottom: s.right, left: s.bottom };
  const w = s.h;
  const gaps = s.colGap.slice(0, -1).reduce((a, b) => a + b, 0);
  const used = s.colW.reduce((a, b) => a + b, 0);
  const room = Math.max(8 * s.colW.length, w - margins.left - margins.right - gaps);
  const k = used > 0 ? room / used : 1;
  return { ...s, ...margins, w, h: s.w, colW: s.colW.map(c => c * k), turn: { rot, w: s.w, h: s.h } };
}

/** Turns a page laid out on its side back onto the real page; `keep` (the page border) is already there. */
export function turnPage(page: Page, turn: TurnBox, keep: Draw | null): void {
  page.width = turn.w;
  page.height = turn.h;
  page.draws = page.draws.map(d => (d === keep ? d : turnDraw(d, turn)));
}

function turnDraw(d: Draw, turn: TurnBox): Draw {
  const x = turn.rot === 90 ? turn.w - d.y : d.y;
  const y = turn.rot === 90 ? d.x : turn.h - d.x;
  if ((d.t === 'line' || d.t === 'rect') && !d.rot) return { ...d, x, y, rot: turn.rot };
  return { ...d, x, y };
}
