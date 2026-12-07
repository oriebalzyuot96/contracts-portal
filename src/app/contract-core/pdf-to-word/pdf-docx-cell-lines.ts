import type { DocxLineStop, DocxSourceLine } from './pdf-docx.types';
import { centreOf } from './pdf-docx-layout-geometry';

/** A row this close under the one before, in font sizes from top to top, is set at the line step of running text. */
const LINE_PITCH = 1.7;
const THIN = 2.5;
const MIN_RULE = 40;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where the page's horizontal rules run, in points from its top. */
export function horizontalRules(shapes: readonly Box[]): number[] {
  return shapes.filter(shape => shape.height <= THIN && shape.width >= MIN_RULE).map(shape => shape.y + shape.height / 2);
}

/** The text with its first `count` characters, white space not counted, cut off: what was cut and what is left. */
function cutAt(text: string, count: number): [string, string] {
  let seen = 0;
  let at = 0;
  while (at < text.length && seen < count) {
    if (text[at].trim()) seen++;
    at++;
  }
  return [text.slice(0, at).trim(), text.slice(at).trim()];
}

/**
 * The line cut into the cells it runs through: a cell whose text fills its column leaves a gap to
 * the next cell too small to tell from a word space, so the whole row arrives as one line. It is
 * cut at each gap after which the text starts where one of the table's columns does.
 */
export function cutAtColumns(line: DocxSourceLine, starts: readonly number[], tolerance: number): DocxSourceLine[] {
  const stops = (line.stops ?? []).filter(stop => stop.x - line.x > tolerance && starts.some(start => Math.abs(start - stop.x) <= tolerance));
  if (!stops.length) return [line];
  if (line.dir === 'rtl') return cutFromTheRight(line, stops);
  const pieces: DocxSourceLine[] = [];
  let rest = line.text;
  let taken = 0;
  let left = line.x;
  for (const stop of stops) {
    const [head, tail] = cutAt(rest, stop.at - taken);
    if (!head || !tail) return [line];
    pieces.push({ ...line, text: head, x: left, width: stop.from - left, runs: undefined, stops: undefined });
    rest = tail;
    taken = stop.at;
    left = stop.x;
  }
  pieces.push({ ...line, text: rest, x: left, width: line.x + line.width - left, runs: undefined, stops: undefined });
  return pieces;
}

/** The same cut for a right-to-left row: the first characters are the right-hand cell. */
function cutFromTheRight(line: DocxSourceLine, stops: readonly DocxLineStop[]): DocxSourceLine[] {
  const pieces: DocxSourceLine[] = [];
  let rest = line.text;
  let taken = 0;
  let right = line.x + line.width;
  for (const stop of stops) {
    const [head, tail] = cutAt(rest, stop.at - taken);
    if (!head || !tail) return [line];
    pieces.push({ ...line, text: head, x: stop.x, width: right - stop.x, runs: undefined, stops: undefined });
    rest = tail;
    taken = stop.at;
    right = stop.from;
  }
  pieces.push({ ...line, text: rest, x: line.x, width: right - line.x, runs: undefined, stops: undefined });
  return pieces;
}

/** Whether a rule runs between the first and the last of the rows: the table draws a line under each of its rows. */
export function ruledBetween(rows: readonly (readonly DocxSourceLine[])[], rules: readonly number[]): boolean {
  if (rows.length < 2 || !rules.length) return false;
  const from = centreOf(rows[0][0]);
  const to = centreOf(rows[rows.length - 1][0]);
  return rules.some(y => y > from && y < to);
}

/**
 * Whether a row of text in a table that rules its rows off is the next line of the cells above it
 * rather than a row of its own: it follows at the step of running text and no rule runs between
 * the two. Such a line belongs in the cell it wraps from; as a row or a paragraph of its own it
 * would cut the table in two.
 */
export function continuesRow(previous: readonly DocxSourceLine[], row: readonly DocxSourceLine[], rules: readonly number[]): boolean {
  const top = Math.min(...row.map(line => line.y));
  const before = Math.min(...previous.map(line => line.y));
  if (top - before > row[0].size * LINE_PITCH) return false;
  const from = centreOf(previous[0]);
  const to = centreOf(row[0]);
  return !rules.some(y => y > from && y < to);
}
