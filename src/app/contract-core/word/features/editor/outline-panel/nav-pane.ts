import { Paragraph, paragraphText } from '../../../engine/model';

/** The Navigation pane's three tabs, as Word names them. */
export enum NavTab {
  Headings = 'headings',
  Pages = 'pages',
  Results = 'results',
}

/** Most search hits the Results tab lists; the count above the list is always the full one. */
export const NAV_RESULTS_LIMIT = 200;
/** Characters of the paragraph shown on each side of a hit. */
const CONTEXT = 32;

/** One search hit with the text round it. */
export interface NavResult {
  para: Paragraph;
  start: number;
  end: number;
  before: string;
  match: string;
  after: string;
}

/** The first hits with a little of their paragraph on each side, for the Results tab. */
export function navResults(
  hits: readonly { para: Paragraph; start: number; end: number }[]
): NavResult[] {
  return hits.slice(0, NAV_RESULTS_LIMIT).map(h => {
    const text = paragraphText(h.para);
    const from = Math.max(0, h.start - CONTEXT);
    const to = Math.min(text.length, h.end + CONTEXT);
    return {
      ...h,
      before: (from > 0 ? '…' : '') + text.slice(from, h.start),
      match: text.slice(h.start, h.end),
      after: text.slice(h.end, to) + (to < text.length ? '…' : ''),
    };
  });
}

/** A heading with its place in the pane. */
export interface NavHeading {
  pid: number;
  level: number;
}

/** Which headings have a deeper heading right under them, and so can fold. */
export function headingParents(headings: readonly NavHeading[]): Set<number> {
  const out = new Set<number>();
  headings.forEach((h, i) => {
    const next = headings[i + 1];
    if (next && next.level > h.level) out.add(h.pid);
  });
  return out;
}

/** The headings left showing once the branches under the folded ones are hidden. */
export function unfolded<T extends NavHeading>(
  headings: readonly T[],
  folded: ReadonlySet<number>
): T[] {
  const out: T[] = [];
  let under: number | null = null;
  for (const h of headings) {
    if (under !== null && h.level <= under) under = null;
    if (under === null) out.push(h);
    if (under === null && folded.has(h.pid)) under = h.level;
  }
  return out;
}
