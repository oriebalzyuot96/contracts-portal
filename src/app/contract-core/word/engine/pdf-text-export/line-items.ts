/**
 * The visual order of a laid-out line, as the page shows it: the line's segments run through the
 * Unicode bidi algorithm at the line's direction (a right-to-left run inside a left-to-right line
 * is embedded, as the page's `dir="rtl"; unicode-bidi: embed` spans are), split where a segment
 * changes level, and placed left to right with the widths the layout measured.
 */
import { reorder, resolveLevels, TextDirection } from '@contract-core/pdf-library/fonts/truetype';
import type { Line, Seg } from '../layout';
import type { LineItem } from './pdf-text-export.types';

const OBJECT = 0xfffc;
const RLE = 0x202b;
const PDF = 0x202c;

/** Natural width of part of a segment in any unit; widths are shared out in proportion to it. */
export type SliceMeasure = (seg: Seg, from: number, to: number) => number;

const byLength: SliceMeasure = (seg, from, to) => (seg.kind === 'text' ? to - from : 1);

export const isTextual = (seg: Seg) =>
  seg.kind === 'text' || seg.kind === 'label' || seg.kind === 'sym';

/** Characters the page draws for a segment (a soft hyphen shows only where the line breaks). */
export function segText(seg: Seg): string {
  if (seg.kind === 'sym' && seg.text === '\u{ad}') return seg.hyphen ? '-' : '';
  return isTextual(seg) ? seg.text : '';
}

interface Run {
  segIndex: number;
  from: number;
  to: number;
  level: number;
}

/** Splits the line into runs of one segment at one bidi level, in logical order. */
function logicalRuns(line: Line): Run[] {
  const cps: number[] = [];
  const owner: { seg: number; at: number }[] = [];
  const push = (cp: number, seg: number, at: number) => {
    cps.push(cp);
    owner.push({ seg, at });
  };
  line.segs.forEach((seg, i) => {
    const text = segText(seg);
    const embed = seg.rtl && !line.rtl && text.length > 0;
    if (embed) push(RLE, -1, 0);
    if (!isTextual(seg)) push(OBJECT, i, 0);
    else {
      let at = 0;
      for (const ch of text) {
        push(ch.codePointAt(0)!, i, at);
        at += ch.length;
      }
    }
    if (embed) push(PDF, -1, 0);
  });
  const { levels } = resolveLevels(cps, line.rtl ? TextDirection.Rtl : TextDirection.Ltr);
  const runs: Run[] = [];
  owner.forEach((o, k) => {
    if (o.seg < 0) return;
    const last = runs[runs.length - 1];
    const size = cps[k] > 0xffff ? 2 : 1;
    if (last && last.segIndex === o.seg && last.level === levels[k] && last.to === o.at)
      last.to = o.at + (isTextual(line.segs[o.seg]) ? size : 0);
    else
      runs.push({
        segIndex: o.seg,
        from: o.at,
        to: o.at + (isTextual(line.segs[o.seg]) ? size : 0),
        level: levels[k],
      });
  });
  const base = line.rtl ? 1 : 0;
  line.segs.forEach((seg, i) => {
    if (isTextual(seg) && !segText(seg) && !runs.some(r => r.segIndex === i))
      runs.splice(insertAt(runs, i), 0, { segIndex: i, from: 0, to: 0, level: base });
  });
  return runs;
}

const insertAt = (runs: Run[], seg: number) => {
  const k = runs.findIndex(r => r.segIndex > seg);
  return k < 0 ? runs.length : k;
};

/** Extra width the line's CSS spacing adds to a piece: letter spacing per character, word spacing per space. */
function spacing(line: Line, seg: Seg, text: string): number {
  if (!isTextual(seg)) return 0;
  const letters = seg.style.letterSpacing ? 0 : line.letterSpacing * Array.from(text).length;
  const words = line.wordSpacing * (text.match(/[ \u{a0}]/gu)?.length ?? 0);
  return letters + words;
}

/**
 * The line's pieces left to right with their places from the line's left edge (`left` is where
 * the first piece starts: a right-to-left line ends at its natural width, so spaces after its
 * last word hang off its left side).
 */
export function lineItems(
  line: Line,
  measure: SliceMeasure = byLength
): { items: LineItem[]; left: number; width: number } {
  const runs = logicalRuns(line);
  const counts = new Map<number, number>();
  for (const r of runs) counts.set(r.segIndex, (counts.get(r.segIndex) ?? 0) + 1);
  const totals = new Map<number, number>();
  const sizes = runs.map(r => {
    if (counts.get(r.segIndex) === 1) return 1;
    const size = measure(line.segs[r.segIndex], r.from, r.to);
    totals.set(r.segIndex, (totals.get(r.segIndex) ?? 0) + size);
    return size;
  });
  const pieces = runs.map((r, k) => {
    const seg = line.segs[r.segIndex];
    const whole = totals.get(r.segIndex) ?? 0;
    const share = counts.get(r.segIndex) === 1 ? 1 : whole > 0 ? sizes[k] / whole : 0;
    const text = segText(seg).slice(r.from, r.to);
    return {
      run: r,
      item: {
        seg,
        segIndex: r.segIndex,
        from: r.from,
        to: r.to,
        text,
        rtl: (r.level & 1) === 1,
        x: 0,
        width: seg.width * share + spacing(line, seg, text),
      } as LineItem,
    };
  });
  const order = reorder(pieces.map(p => p.run.level));
  const items = order.map(i => pieces[i].item);
  let x = 0;
  for (const item of items) {
    item.x = x;
    x += item.width;
  }
  const left = line.rtl ? line.natural - x : 0;
  for (const item of items) item.x += left;
  return { items, left, width: x };
}
