export type ReadAloudLanguage = 'ar' | 'en';

/** A stretch of a page's text spoken as one utterance, with its place in that text. */
export interface ReadAloudPiece {
  start: number;
  end: number;
  language: ReadAloudLanguage;
}

const ARABIC_LETTER = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/g;
const LATIN_LETTER = /[A-Za-z]/g;
const SENTENCE = /[^.!?؟؛\n]+[.!?؟؛]*/g;
const SPACE = /\s/;
const WORD = /\S+/g;

/**
 * Chrome stops speaking an utterance after about fifteen seconds, so a long sentence is spoken
 * in parts no longer than this.
 */
export const READ_ALOUD_MAX_PIECE = 220;

export const READ_ALOUD_RATES: readonly number[] = [0.75, 1, 1.25, 1.5, 2];

/** Arabic when Arabic letters outnumber Latin ones; the fallback when the text has neither. */
export function detectLanguage(text: string, fallback: ReadAloudLanguage): ReadAloudLanguage {
  const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
  const latin = text.match(LATIN_LETTER)?.length ?? 0;
  if (arabic === 0 && latin === 0) return fallback;
  return arabic >= latin ? 'ar' : 'en';
}

/** The BCP 47 tag a voice is asked for. */
export function speechTag(language: ReadAloudLanguage): string {
  return language === 'ar' ? 'ar-SA' : 'en-US';
}

function trimRange(text: string, start: number, end: number): [number, number] {
  while (start < end && SPACE.test(text[start])) start++;
  while (end > start && SPACE.test(text[end - 1])) end--;
  return [start, end];
}

function wordLanguage(word: string): ReadAloudLanguage | null {
  const arabic = word.match(ARABIC_LETTER)?.length ?? 0;
  const latin = word.match(LATIN_LETTER)?.length ?? 0;
  if (arabic === 0 && latin === 0) return null;
  return arabic >= latin ? 'ar' : 'en';
}

/**
 * A stretch of text as runs of one language each, so Arabic words go to an Arabic voice and
 * English words to an English one: a voice skips or misreads the other script. Numbers and
 * punctuation stay with the words before them. Drawn-order Arabic is left whole, since its
 * words are not in reading order yet.
 */
export function languageRuns(
  text: string,
  start: number,
  end: number,
  fallback: ReadAloudLanguage
): ReadAloudPiece[] {
  const whole = text.slice(start, end);
  if (isVisualOrder(whole)) return [{ start, end, language: detectLanguage(whole, fallback) }];
  const runs: ReadAloudPiece[] = [];
  let runStart = start;
  let language: ReadAloudLanguage | null = null;
  for (const match of whole.matchAll(WORD)) {
    const found = wordLanguage(match[0]);
    if (!found || found === language) continue;
    const at = start + (match.index ?? 0);
    if (language) {
      runs.push({ start: runStart, end: trimRange(text, runStart, at)[1], language });
      runStart = at;
    }
    language = found;
  }
  runs.push({ start: runStart, end, language: language ?? fallback });
  return runs;
}

/**
 * Splits text into sentences, sentences longer than the limit at a space before it, and each of
 * those into runs of one language.
 */
export function splitIntoPieces(
  text: string,
  fallback: ReadAloudLanguage,
  maxLength = READ_ALOUD_MAX_PIECE
): ReadAloudPiece[] {
  const pieces: ReadAloudPiece[] = [];
  const push = (from: number, to: number): void => {
    const [start, end] = trimRange(text, from, to);
    if (end > start) pieces.push(...languageRuns(text, start, end, fallback));
  };
  for (const match of text.matchAll(SENTENCE)) {
    let start = match.index ?? 0;
    const end = start + match[0].length;
    while (end - start > maxLength) {
      let cut = start + maxLength;
      while (cut > start && !SPACE.test(text[cut])) cut--;
      if (cut === start) cut = start + maxLength;
      push(start, cut);
      start = cut;
    }
    push(start, end);
  }
  return pieces;
}

/** The word around a position: the run of non-space characters that holds it. */
export function wordAt(text: string, index: number): { start: number; end: number } {
  let start = Math.max(0, Math.min(index, text.length));
  let end = start;
  while (start > 0 && !SPACE.test(text[start - 1])) start--;
  while (end < text.length && !SPACE.test(text[end])) end++;
  return { start, end };
}

/** The index of the piece holding a position, or of the next piece after it. */
export function pieceIndexAt(pieces: readonly ReadAloudPiece[], offset: number): number {
  const index = pieces.findIndex(piece => offset < piece.end);
  return index === -1 ? pieces.length - 1 : index;
}

const PRESENTATION_FORM = /[ﭐ-﷿ﹰ-﻿]/;
const LTR_RUN = /[0-9A-Za-z٠-٩](?:[0-9A-Za-z٠-٩.,:/%-]*[0-9A-Za-z٠-٩])?/g;
const MIRRORED: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '<': '>',
  '>': '<',
  '«': '»',
  '»': '«',
};

/**
 * Some PDFs (often made from Word) store Arabic as presentation-form glyphs in the order they
 * are drawn, left to right, so the text reads backwards. Such text has presentation forms,
 * which logically ordered Arabic does not.
 */
export function isVisualOrder(text: string): boolean {
  return PRESENTATION_FORM.test(text);
}

const LATIN = /[A-Za-z]/;
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const ONLY_SPACE = /^\s+$/;

interface DrawnPart {
  text: string;
  /** A run of Latin words and numbers, which is drawn in reading order already. */
  ltr: boolean;
}

/**
 * A drawn-order line as its left-to-right runs and what lies between them. Words after a Latin
 * word belong to its run ("Digital Contracts 2026"); a number alone is a run of its own.
 */
function drawnParts(text: string): DrawnPart[] {
  const parts: DrawnPart[] = [];
  let at = 0;
  let run: { start: number; end: number } | null = null;
  const close = (): void => {
    if (!run) return;
    if (run.start > at) parts.push({ text: text.slice(at, run.start), ltr: false });
    parts.push({ text: text.slice(run.start, run.end), ltr: true });
    at = run.end;
    run = null;
  };
  for (const match of text.matchAll(LTR_RUN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const joins =
      run &&
      LATIN.test(text.slice(run.start, run.end)) &&
      ONLY_SPACE.test(text.slice(run.end, start));
    if (run && joins) {
      run.end = end;
      continue;
    }
    close();
    run = { start, end };
  }
  close();
  if (at < text.length) parts.push({ text: text.slice(at), ltr: false });
  return parts;
}

const flipped = (text: string): string =>
  [...text]
    .reverse()
    .map(char => MIRRORED[char] ?? char)
    .join('');

/** A line that starts and ends with Latin words is an English line holding some Arabic. */
function isLeftToRightLine(text: string): boolean {
  const strong = [...text].filter(char => LATIN.test(char) || ARABIC.test(char));
  return strong.length > 0 && LATIN.test(strong[0]) && LATIN.test(strong[strong.length - 1]);
}

/**
 * One line of drawn-order text in reading order. In an Arabic line the line is reversed while
 * its runs of Latin words and numbers keep their own order, and brackets are mirrored; in an
 * English line only the Arabic stretches are turned. The glyphs become plain letters.
 */
export function toLogicalOrder(text: string): string {
  if (!isVisualOrder(text)) return text;
  const parts = drawnParts(text);
  const ordered = isLeftToRightLine(text)
    ? parts.map(part => (part.ltr || !ARABIC.test(part.text) ? part.text : flipped(part.text)))
    : parts.reverse().map(part => (part.ltr ? part.text : flipped(part.text)));
  return ordered.join('').normalize('NFKC');
}

const SPOKEN_LETTERS: Readonly<Record<string, string>> = { ی: 'ي', ک: 'ك', ھ: 'ه', ہ: 'ه' };

/**
 * Text as a voice should get it: some files store Arabic with Persian and Urdu letters that look
 * the same on the page but that an Arabic voice misreads. Every letter maps to one letter, so
 * positions in the text stay the same.
 */
export function spokenText(text: string): string {
  return text.replace(/[یکھہ]/g, letter => SPOKEN_LETTERS[letter]);
}
