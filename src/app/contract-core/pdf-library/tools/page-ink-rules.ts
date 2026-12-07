import type { InkMark } from '../models/tools-ink-mark.model';
import type { PageInk } from '../models/tools-page-ink.model';
import type { BlankOptions } from '../models/tools-blank-options.model';
import { HEADER_FOOTER_BAND } from '../constants/tools-3.constants';
export function union(a: InkMark | null, b: InkMark): InkMark {
  if (!a) return { ...b, kind: 'path' };
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    kind: 'path',
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

const area = (mark: InkMark): number => (mark.width + 1) * (mark.height + 1);

function insideBands(mark: InkMark, pageHeight: number): boolean {
  const band = pageHeight * HEADER_FOOTER_BAND;
  return mark.y + mark.height <= band || mark.y >= pageHeight - band;
}

/** The marks that count under `options`. */
export function countedMarks(ink: PageInk, options: BlankOptions): InkMark[] {
  return options.ignoreHeadersFooters
    ? ink.marks.filter(mark => !insideBands(mark, ink.height))
    : [...ink.marks];
}

/**
 * Whether a page shows nothing: no drawing annotation, no text, and pictures and shapes covering
 * no more than the tolerance (a share of the page, in percent).
 */
export function isBlankInk(ink: PageInk, options: BlankOptions): boolean {
  if (ink.saturated || ink.annotations > 0) return false;
  const marks = countedMarks(ink, options);
  if (marks.some(mark => mark.kind === 'text')) return false;
  const covered = marks.reduce((sum, mark) => sum + area(mark), 0);
  return covered <= (ink.width * ink.height * Math.max(0, options.tolerance)) / 100;
}

/** Where the marks that count lie together on the shown page; null when none count. */
export function inkExtent(ink: PageInk, options?: BlankOptions): InkMark | null {
  if (!options) return ink.bounds;
  let extent: InkMark | null = null;
  for (const mark of countedMarks(ink, options)) extent = union(extent, mark);
  return extent;
}

