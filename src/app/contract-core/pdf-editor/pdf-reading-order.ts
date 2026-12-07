import { LineDirection } from './enums/line-direction.enum';
import { ReadingRisk } from './enums/reading-risk.enum';
import type { PageTextLine } from './models/text-edit-page-text-line.model';
import type { Base } from './types/reading-order-base.types';
import type { ReadingLine } from './models/reading-order-reading-line.model';
import type { Run } from './models/reading-order-run.model';

const RTL_LETTER =
  /[\u0590-\u05ff\u0600-\u065f\u066a-\u06ef\u06fa-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const LTR_LETTER = /[A-Za-z\u00c0-\u024f]/;
const WESTERN_DIGIT = /[0-9]/;
const BRACKET = /[()[\]{}«»“”<>]/;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}»”"'\-–—…]$/;
/** The runs of letters (and Western digits, which read left to right) of one line, in stored order. */
function runsOf(text: string): {
  runs: Run[];
  first: Base | null;
  hasRtl: boolean;
  hasLtr: boolean;
} {
  const runs: Run[] = [];
  let first: Base | null = null;
  let hasRtl = false;
  let hasLtr = false;
  for (const char of text) {
    let dir: Base | null = null;
    if (RTL_LETTER.test(char)) {
      dir = 'rtl';
      hasRtl = true;
      first ??= dir;
    } else if (LTR_LETTER.test(char)) {
      dir = 'ltr';
      hasLtr = true;
      first ??= dir;
    } else if (WESTERN_DIGIT.test(char)) {
      dir = 'ltr';
    }
    if (!dir) continue;
    if (runs[runs.length - 1]?.dir !== dir) runs.push({ dir });
  }
  return { runs, first, hasRtl, hasLtr };
}

function lineDirection(hasRtl: boolean, hasLtr: boolean, base: Base): LineDirection {
  if (hasRtl && hasLtr) return LineDirection.Mixed;
  if (hasRtl) return LineDirection.Rtl;
  if (hasLtr) return LineDirection.Ltr;
  return base === 'rtl' ? LineDirection.Rtl : LineDirection.Ltr;
}

/** Analyses one line of extracted text: its direction and what could mislead a reader of it. */
export function analyzeReadingLine(line: PageTextLine, index: number): ReadingLine {
  const { runs, first, hasRtl, hasLtr } = runsOf(line.text);
  const base: Base = first ?? line.dir;
  const direction = lineDirection(hasRtl, hasLtr, base);
  const risks: ReadingRisk[] = [];
  if (first && first !== line.dir) risks.push(ReadingRisk.DeclaredDirection);
  if (direction === LineDirection.Mixed) {
    if (runs.filter(run => run.dir !== base).length >= 2) risks.push(ReadingRisk.RunOrder);
    const last = runs[runs.length - 1];
    if (last && last.dir !== base && TRAILING_PUNCTUATION.test(line.text.trimEnd())) {
      risks.push(ReadingRisk.TrailingPunctuation);
    }
    if (BRACKET.test(line.text)) risks.push(ReadingRisk.Brackets);
  }
  return { index, text: line.text, direction, base, risks };
}

/** The page's lines in the order they are stored (reading order), each with its direction and risks. */
export function analyzeReadingOrder(lines: readonly PageTextLine[]): ReadingLine[] {
  return lines.map((line, index) => analyzeReadingLine(line, index));
}

export function riskyLines(lines: readonly ReadingLine[]): number {
  return lines.filter(line => line.risks.length > 0).length;
}
