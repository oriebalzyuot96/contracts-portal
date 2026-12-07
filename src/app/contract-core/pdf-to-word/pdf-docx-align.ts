import type { DocxAlign, DocxFrame, DocxSourceLine } from './pdf-docx.types';
import { EDGE_TOLERANCE, FAR_SHARE } from './constants';
import type { Working } from './models/working-paragraph.model';
import { medianOf } from './pdf-docx-line-metrics';
import type { MeasuredLine } from './pdf-docx-fonts';

/** How far past its longest line a ragged paragraph may run: less than a short word, more than a font's rounding. */
const WRAP_SLACK = 6;

/**
 * How far short of the text area's trailing edge the paragraph wraps. Justified text ends at its
 * own edge. Ragged text of several lines wraps no further out than its longest line reached: set
 * in a box narrower than the text area, it would otherwise take up words the PDF had put on the
 * next line, and end a line short of where the PDF ended.
 */
export function rightIndentOf(w: Working, align: DocxAlign, frame: DocxFrame): number | undefined {
  const rtl = w.lines[0].dir === 'rtl';
  if (align === 'left' && w.lines.length > 1 && !w.marker && !w.tabs.length) {
    const reach = rtl ? Math.min(...w.lines.map(l => l.x)) - frame.left : frame.right - Math.max(...w.lines.map(l => l.x + l.width));
    return reach > WRAP_SLACK + EDGE_TOLERANCE ? Math.round((reach - WRAP_SLACK) * 2) / 2 : undefined;
  }
  if (align !== 'both') return undefined;
  const edge = medianOf(w.lines.slice(0, -1).map(l => (rtl ? l.x : l.x + l.width)));
  const gap = rtl ? edge - frame.left : frame.right - edge;
  return gap > EDGE_TOLERANCE ? Math.round(gap * 2) / 2 : undefined;
}

/** How far a measured width may pass the room it has before the line is taken to wrap: what measuring is out by. */
const MEASURE_TOLERANCE = 0.5;
/** How far inside the widths that would change a break the wrap edge is put. */
const WRAP_MARGIN = 1;

export interface WrapRoom {
  /** How wide the paragraph's lines may run, in points. */
  readonly room: number;
  /** Set when no width breaks every line where the PDF broke it: each line then ends with a break of its own. */
  readonly keepLines: boolean;
}

/**
 * The room a paragraph needs for the Word font to break its lines where the PDF broke them: wide
 * enough for its widest line, too narrow for any line to take the first word of the line under it.
 * The room it already has is kept when it does that. When the font's widths leave no such room,
 * the room fits the widest line and every line keeps its own end. Null when the lines were not all
 * measured, or when the lines cannot fit within `most`.
 */
export function wrapRoomOf(lines: readonly MeasuredLine[], room: number, firstLine: number, most: number): WrapRoom | null {
  if (lines.length < 2 || lines.some(line => line.setWidth === undefined || line.setLead === undefined)) return null;
  const widths = lines.map((line, index) => (line.setWidth as number) + (index ? 0 : firstLine));
  const widest = Math.max(...widths);
  const pullsUp = Math.min(...widths.slice(0, -1).map((wide, index) => wide + (lines[index + 1].setLead as number)));
  if (room >= widest - MEASURE_TOLERANCE && room <= pullsUp - WRAP_MARGIN) return { room, keepLines: false };
  const least = Math.ceil((widest + WRAP_MARGIN) * 2) / 2;
  if (least > most) return null;
  const top = Math.floor((pullsUp - WRAP_MARGIN) * 2) / 2;
  if (top >= least) return { room: Math.min(top, Math.max(least, room)), keepLines: false };
  return { room: Math.max(least, room), keepLines: true };
}

export function leadOf(line: DocxSourceLine, frame: DocxFrame): number {
  return line.dir === 'rtl' ? frame.right - (line.x + line.width) : line.x - frame.left;
}

export function alignOf(w: Working, frame: DocxFrame, dir: 'ltr' | 'rtl'): DocxAlign {
  if (w.center) return 'center';
  const lines = w.lines;
  const rightEdge = (l: DocxSourceLine) => l.x + l.width;
  if (lines.length > 1) {
    const body = lines.slice(0, -1);
    const edges = body.map(l => (dir === 'rtl' ? l.x : rightEdge(l)));
    const level = Math.max(...edges) - Math.min(...edges) <= EDGE_TOLERANCE;
    const reach = dir === 'rtl' ? frame.left + (frame.right - frame.left) * 0.4 : frame.left + (frame.right - frame.left) * 0.6;
    const far = dir === 'rtl' ? edges[0] <= reach : edges[0] >= reach;
    // One full line says nothing about the rest: it is justified only when it ends at the edge of the text area.
    const atEdge = Math.abs(edges[0] - (dir === 'rtl' ? frame.left : frame.right)) <= EDGE_TOLERANCE;
    if (level && far && (body.length > 1 || atEdge)) return 'both';
  }
  const farFromLeft = lines.every(l => l.x - frame.left > (frame.right - frame.left) * FAR_SHARE);
  if (dir === 'ltr' && (!w.marker || farFromLeft) && lines.every(l => Math.abs(rightEdge(l) - frame.right) <= EDGE_TOLERANCE)) {
    const ragged = lines.some(l => l.x - frame.left > 20);
    if (ragged && lines.length === 1) return 'right';
    if (lines.length > 1 && lines.every(l => l.x - frame.left > 20)) return 'right';
  }
  return 'left';
}
