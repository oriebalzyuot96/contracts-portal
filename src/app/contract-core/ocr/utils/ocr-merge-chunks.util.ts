import { CLEAR_GAP_RATIO } from '../constants/ocr-line-split.constants';
import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrWord } from '../models/ocr-word.model';
import { union } from './ocr-box.util';
import { fixDigitLookalikes } from './ocr-digit-lookalikes.util';
import { fixLatinCase } from './ocr-latin-case.util';

/** The reading of one piece of a long line (null when nothing was read) and whether a space lay before it on the page. */
export interface ChunkReading {
  readonly line: OcrLine | null;
  readonly spaceBefore: boolean;
  /** The cut's gap as a multiple of the typical glyph gap; with no value the space flag is trusted. */
  readonly gapRatio?: number;
}

const DIGIT = /[0-9\u0660-\u0669\u06f0-\u06f9]/;
const LATIN = /[A-Za-z]/;
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;

/** Both characters are digits, or letters of one script: a cut between them needs a clear gap to be a space. */
function sameRun(left: string, right: string): boolean {
  return (DIGIT.test(left) && DIGIT.test(right)) || (LATIN.test(left) && LATIN.test(right)) || (ARABIC.test(left) && ARABIC.test(right) && !DIGIT.test(left) && !DIGIT.test(right));
}

/**
 * The two halves of a word cut by a piece boundary, as one word. Each half was put right alone when
 * its piece was read, but a rule can need the whole word (an account number is only recognised at
 * its full length), so the corrections run again on the joined text.
 */
function joinWords(first: OcrWord, second: OcrWord): OcrWord {
  return {
    text: fixDigitLookalikes(fixLatinCase(first.text + second.text)),
    box: union([first.box, second.box]),
    confidence: Math.min(first.confidence, second.confidence),
    direction: first.direction,
  };
}

/**
 * Joins the readings of the pieces of one long line (given left to right on the page) into one
 * line. The line reads right to left when most of its words do, and then its pieces are taken from
 * the right; each piece already holds its words in reading order. Where the cut fell on a space the
 * pieces stay separate words; where it fell inside a word the last word of one piece and the first
 * of the next become one word, with no space. A piece that read nothing counts as a space.
 * O(words).
 */
export function mergeChunkLines(readings: readonly ChunkReading[]): OcrLine | null {
  const pieces = readings.filter((reading): reading is ChunkReading & { line: OcrLine } => reading.line !== null);
  if (!pieces.length) return null;
  const total = pieces.reduce((sum, piece) => sum + piece.line.words.length, 0);
  const rtlWords = pieces.filter(piece => piece.line.direction === OcrDirection.RightToLeft).reduce((sum, piece) => sum + piece.line.words.length, 0);
  const direction = rtlWords * 2 > total ? OcrDirection.RightToLeft : OcrDirection.LeftToRight;
  const spaceBefore = (index: number): boolean => {
    const reading = readings.indexOf(pieces[index]);
    if (reading > 0 && readings[reading - 1].line === null) return true;
    return pieces[index].spaceBefore;
  };
  /** Whether a space belongs between the end of the logical-earlier piece and the start of the next. */
  const spaceBetween = (earlier: number, later: number, cutPiece: number): boolean => {
    if (!spaceBefore(cutPiece)) return false;
    const ratio = pieces[cutPiece].gapRatio;
    if (ratio === undefined || ratio >= CLEAR_GAP_RATIO) return true;
    const left = pieces[earlier].line.words[pieces[earlier].line.words.length - 1]?.text ?? '';
    const right = pieces[later].line.words[0]?.text ?? '';
    return !sameRun(left.slice(-1), right.slice(0, 1));
  };
  const order = pieces.map((_, index) => index);
  if (direction === OcrDirection.RightToLeft) order.reverse();
  const words: OcrWord[] = [];
  order.forEach((index, position) => {
    const next = pieces[index].line.words;
    if (!next.length) return;
    const previousIndex = order[position - 1];
    const rightToLeft = direction === OcrDirection.RightToLeft;
    const boundary = position === 0 ? true : spaceBetween(previousIndex, index, rightToLeft ? previousIndex : index);
    if (!boundary && words.length) words.push(joinWords(words.pop() as OcrWord, next[0]), ...next.slice(1));
    else words.push(...next);
  });
  return {
    text: words.map(word => word.text).join(' '),
    box: union(pieces.map(piece => piece.line.box)),
    confidence: Math.min(...pieces.map(piece => piece.line.confidence)),
    direction,
    words,
  };
}
