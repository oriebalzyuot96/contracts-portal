import type { DocxRun, DocxShape, DocxSourceLine } from './pdf-docx.types';

const MIN_ROW_OVERLAP = 0.5;
/** A box that reaches less than this share of a font size into a line does not shade it. */
const MIN_REACH = 0.25;
/** A box's edge within this many average letters of a word's edge is taken to end at the word. */
const WORD_SNAP = 1.5;
const NARROW = /[\s.,:;'"!|/\\()[\]ijlItfr1]/;
const WIDE = /[mwMW@]/;
const WORDY = /[\p{L}\p{N}]/u;

const widthOf = (ch: string): number => (NARROW.test(ch) ? 0.5 : WIDE.test(ch) ? 1.5 : ch === ch.toLowerCase() ? 1 : 1.2);

/** The letter boundary nearest a share of the line's width, or the edge of a word when one is close by. */
function cutIndex(chars: readonly string[], ends: readonly number[], share: number): number {
  let nearest = 0;
  let word = 0;
  ends.forEach((end, i) => {
    if (Math.abs(end - share) < Math.abs(ends[nearest] - share)) nearest = i;
    const edge = i === 0 || i === chars.length || WORDY.test(chars[i - 1]) !== WORDY.test(chars[i]);
    if (edge && Math.abs(end - share) < Math.abs(ends[word] - share)) word = i;
  });
  return Math.abs(ends[word] - share) <= WORD_SNAP / chars.length ? word : nearest;
}

/** The run cut at the given letters of its text, each piece taking its share of the run's width; the piece between the cuts is shaded. */
function cutRun(run: DocxRun, start: number, end: number, fill: string, rtl: boolean): DocxRun[] {
  const chars = [...run.text];
  const from = Math.max(0, Math.min(chars.length, start));
  const to = Math.max(0, Math.min(chars.length, end));
  if (to <= from) return [run];
  if (from === 0 && to === chars.length) return [{ ...run, shade: fill }];
  if (run.footnoteId !== undefined) return [run];
  const piece = (a: number, b: number, shade: string | undefined): DocxRun => {
    const lead = (rtl ? chars.length - b : a) / chars.length;
    return {
      ...run,
      text: chars.slice(a, b).join(''),
      x: run.x + run.width * lead,
      width: (run.width * (b - a)) / chars.length,
      left: undefined,
      right: undefined,
      shade: shade ?? run.shade,
    };
  };
  return [piece(0, from, undefined), piece(from, to, fill), piece(to, chars.length, undefined)].filter(part => part.text);
}

/**
 * The line with the part of its text that a filled box lies behind shaded in the box's colour, or
 * null when the box is not behind the line. The letters' places are not known here, so where the
 * shading starts and ends is judged from rough letter widths and drawn to the nearest word's edge.
 */
export function shadedBy(line: DocxSourceLine, box: DocxShape): DocxSourceLine | null {
  const fill = box.fill;
  const down = Math.min(line.y + line.height, box.y + box.height) - Math.max(line.y, box.y);
  const across = Math.min(line.x + line.width, box.x + box.width) - Math.max(line.x, box.x);
  if (!fill || line.width <= 0 || down < line.height * MIN_ROW_OVERLAP || across < line.size * MIN_REACH) return null;
  const rtl = line.dir === 'rtl';
  const runs: readonly DocxRun[] = line.runs?.length ? line.runs : [{ text: line.text, x: line.x, width: line.width, size: line.size }];
  const chars = runs.flatMap(run => [...run.text]);
  const total = chars.reduce((sum, ch) => sum + widthOf(ch), 0);
  if (!total) return null;
  const ends = [0];
  for (const ch of chars) ends.push(ends[ends.length - 1] + widthOf(ch) / total);
  const shareOf = (x: number): number => {
    const share = (x - line.x) / line.width;
    return Math.min(1, Math.max(0, rtl ? 1 - share : share));
  };
  const sides = [shareOf(box.x), shareOf(box.x + box.width)].sort((a, b) => a - b);
  const start = cutIndex(chars, ends, sides[0]);
  const end = cutIndex(chars, ends, sides[1]);
  if (end <= start) return null;
  if (start === 0 && end === chars.length && !line.runs?.length) return { ...line, shade: fill };
  let before = 0;
  const cut = runs.flatMap(run => {
    const made = cutRun(run, start - before, end - before, fill, rtl);
    before += [...run.text].length;
    return made;
  });
  return { ...line, runs: cut };
}
