import {
  AMOUNT_MIN_DIGITS,
  ARABIC_THOUSANDS,
  BADGE_LETTER,
  BADGE_READING,
  COMPLEXITY_TEXT,
  COMPLEXITY_WORD,
  CURRENCY_WORD,
  DATE_DMY,
  DATE_YMD,
} from '../constants/ocr-text-rules.constants';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrWord } from '../models/ocr-word.model';

import { OcrDirection } from '../enums/ocr-direction.enum';

const EASTERN = /[٠-٩۰-۹]/g;
const EASTERN_DECIMAL = '٫';
const LATIN_AMOUNT_DECIMAL = /^(\d{1,})(\d{2})$/;
const toLatin = (text: string): string => text.replace(EASTERN, digit => String(digit.charCodeAt(0) >= 0x06f0 ? digit.charCodeAt(0) - 0x06f0 : digit.charCodeAt(0) - 0x0660));
const digitBaseForWord = (word: OcrWord, line: OcrLine): number => {
  if (/[۰-۹]/.test(word.text)) return 0x06f0;
  if (/[٠-٩]/.test(word.text)) return 0x0660;
  if (line.direction === OcrDirection.RightToLeft) return 0x0660;
  return 0;
};
/** Writes the Latin digits of `shape` in the digit system of the line or word, with Eastern thousands and decimal. */
const sameDigits = (shape: string, word: OcrWord, line: OcrLine): string => {
  const base = digitBaseForWord(word, line);
  if (!base) return shape;
  return shape
    .replace(/\d/g, digit => String.fromCharCode(base + Number(digit)))
    .replace(/,/g, ARABIC_THOUSANDS)
    .replace(/\./g, EASTERN_DECIMAL);
};
const rebuilt = (line: OcrLine, words: readonly OcrWord[]): OcrLine => ({ ...line, words, text: words.map(word => word.text).join(' ') });
const isDigitToken = (text: string): boolean => /^\d+$/.test(toLatin(text));
/** Joins neighbouring all-digit words (detector split one date/amount into tokens). */
export function coalesceDigitRuns(line: OcrLine): OcrLine {
  const words: OcrWord[] = [];
  for (const word of line.words) {
    const prev = words[words.length - 1];
    if (prev && isDigitToken(prev.text) && isDigitToken(word.text)) {
      words[words.length - 1] = { ...prev, text: prev.text + word.text };
      continue;
    }
    words.push(word);
  }
  return words.length === line.words.length ? line : rebuilt(line, words);
}

const GLUE_ONLY = /^[/\-.,٬٫،]+$/;
const OPEN_NUMBER = /^[\d\u0660-\u0669\u06f0-\u06f9/\-.,٬٫،]+$/;
const HAS_DIGIT = /[\d\u0660-\u0669\u06f0-\u06f9]/;
const HAS_GLUE = /[/\-.,٬٫،]/;

/**
 * Joins a number the detector split on a slash, comma, or decimal. The digit script of the first
 * group is kept. O(words).
 */
function foldSplitNumbers(line: OcrLine): OcrLine {
  const source = coalesceDigitRuns(line);
  const words: OcrWord[] = [];
  for (const word of source.words) {
    const prev = words[words.length - 1];
    const open = !!prev && OPEN_NUMBER.test(prev.text) && HAS_DIGIT.test(prev.text);
    if (open && GLUE_ONLY.test(word.text)) {
      words[words.length - 1] = { ...prev, text: prev.text + word.text };
      continue;
    }
    if (open && HAS_GLUE.test(prev.text) && isDigitToken(word.text)) {
      words[words.length - 1] = { ...prev, text: prev.text + word.text };
      continue;
    }
    words.push(word);
  }
  return words.length === line.words.length && words.every((item, at) => item === line.words[at]) ? line : rebuilt(line, words);
}

const validDate = (day: number, month: number, year: number): boolean =>
  day >= 1 && day <= 31 && month >= 1 && month <= 12 && ((year >= 1900 && year <= 2100) || (year >= 1300 && year <= 1600));

/** Big-O notation inside a line of code: o(1) is O(1). O(words). */
export function fixComplexityNotation(line: OcrLine): OcrLine {
  const words = line.words.map(word => (COMPLEXITY_WORD.test(word.text) ? { ...word, text: 'O' + word.text.slice(1) } : word));
  const text = line.text.replace(COMPLEXITY_TEXT, 'O$1');
  return { ...line, text, words };
}

/**
 * A badge read as a number and a lone letter on a right-to-left page is an Arabic answer badge: its
 * letter is the stylised ج the reader cannot read, so the line becomes ج and the number. Any other
 * line comes back as it is. O(words).
 */
const BADGE_LETTER_ONLY = /^[\u0621-\u064A]$/;

/**
 * A one-letter badge drawn beside an answer is often detected as its own line. Join it to the
 * answer on the same row so the reading is "أ الرياض" rather than two lines. O(lines²), few lines.
 */
export function joinBadgeLetters(lines: readonly OcrLine[]): OcrLine[] {
  const partnerOf = new Map<number, number>();
  const taken = new Set<number>();
  for (let index = 0; index < lines.length; index++) {
    const letter = lines[index].text.trim();
    if (!BADGE_LETTER_ONLY.test(letter)) continue;
    const box = lines[index].box;
    const mid = box.y + box.height / 2;
    let best = -1;
    let bestDelta = Infinity;
    for (let other = 0; other < lines.length; other++) {
      if (other === index || taken.has(other) || BADGE_LETTER_ONLY.test(lines[other].text.trim())) continue;
      const answer = lines[other].box;
      const delta = Math.abs(mid - (answer.y + answer.height / 2));
      const limit = Math.max(box.height, answer.height) * 0.7;
      const gap = box.x - (answer.x + answer.width);
      if (delta > limit || box.x < answer.x || gap > answer.height * 6) continue;
      if (delta < bestDelta) {
        bestDelta = delta;
        best = other;
      }
    }
    if (best < 0) continue;
    partnerOf.set(index, best);
    taken.add(best);
  }
  const skip = new Set<number>();
  const joined: OcrLine[] = [];
  for (let index = 0; index < lines.length; index++) {
    if (skip.has(index) || taken.has(index)) continue;
    const partner = partnerOf.get(index);
    if (partner === undefined) {
      joined.push(lines[index]);
      continue;
    }
    const answer = lines[partner];
    skip.add(partner);
    joined.push({
      ...answer,
      text: `${lines[index].text.trim()} ${answer.text}`.trim(),
      words: [...lines[index].words, ...answer.words],
      confidence: Math.min(lines[index].confidence, answer.confidence),
    });
  }
  return joined;
}

export function arabicAnswerBadge(line: OcrLine): OcrLine {
  const found = BADGE_READING.exec(line.text.trim());
  if (!found) return line;
  const number = found[1] ?? found[2];
  const first = line.words[0];
  const word: OcrWord = { ...first, text: BADGE_LETTER + number, confidence: Math.max(first.confidence, 0.5), box: line.box };
  return { ...line, words: [word], text: word.text };
}

/**
 * Puts back the separators the reader dropped from a number, from the digits alone: a run of eight
 * digits that is a valid date gets its slashes, and a run of five or more digits that stands beside
 * a currency word is grouped in threes with the thousands separator (in the digit system it was
 * written in). Anything that already holds a separator is left alone. O(words).
 */
const AMOUNT_SPLIT = /([\d\u0660-\u0669\u06f0-\u06f9]+)|([^\d\u0660-\u0669\u06f0-\u06f9]+)/g;

/**
 * An amount read left to right off an Arabic line has its groups backwards: ٥٠،٠٠٠،٣٥ is
 * ٣٥٬٠٠٠٫٥٠. Only a two-digit group on the left and a two-digit group on the right are turned.
 */
const NOT_DIGIT = '[^\\d\\u0660-\\u0669\\u06f0-\\u06f9]';
const AMOUNT_BODY = new RegExp(
  `^(${NOT_DIGIT}*)([\\d\\u0660-\\u0669\\u06f0-\\u06f9]+(?:${NOT_DIGIT}+[\\d\\u0660-\\u0669\\u06f0-\\u06f9]+)+)(${NOT_DIGIT}*)$`
);

export function unreverseEasternAmount(text: string): string | null {
  const wrapped = text.match(AMOUNT_BODY);
  if (!wrapped) return null;
  const prefix = wrapped[1] ?? '';
  const suffix = wrapped[3] ?? '';
  const parts = (wrapped[2] ?? '').match(AMOUNT_SPLIT);
  if (!parts) return null;
  const groups: string[] = [];
  const seps: string[] = [];
  for (const part of parts) {
    if (/^[\d\u0660-\u0669\u06f0-\u06f9]+$/.test(part)) groups.push(part);
    else if (groups.length) seps.push(part);
  }
  if (groups.length < 2 || groups[0].length !== 2 || groups[groups.length - 1].length !== 2) return null;
  if (!groups.slice(1, -1).some(group => group.length >= 3)) return null;
  const beforeLast = seps[seps.length - 1] ?? '';
  if (/[.٫]/.test(beforeLast)) return null;
  const ordered = [...groups].reverse();
  const body = ordered.slice(0, -1).join('٬');
  const before = prefix && !/\s$/.test(prefix) ? `${prefix} ` : prefix;
  const after = suffix && !/^\s/.test(suffix) ? ` ${suffix}` : suffix;
  return `${before}${body}٫${ordered[ordered.length - 1]}${after}`;
}

/**
 * A thousands amount read from the left: the three-digit group comes first. ٥٠٠،١٢ beside a currency
 * word is ١٢٬٥٠٠. Two groups only, so a decimal amount is left to the rule above.
 */
export function unreverseThousands(text: string): string | null {
  const wrapped = text.match(AMOUNT_BODY);
  if (!wrapped) return null;
  const prefix = wrapped[1] ?? '';
  const suffix = wrapped[3] ?? '';
  const parts = (wrapped[2] ?? '').match(AMOUNT_SPLIT);
  if (!parts) return null;
  const groups: string[] = [];
  for (const part of parts) if (/^[\d\u0660-\u0669\u06f0-\u06f9]+$/.test(part)) groups.push(part);
  if (groups.length !== 2 || groups[0].length !== 3 || groups[1].length !== 2) return null;
  const before = prefix && !/\s$/.test(prefix) ? `${prefix} ` : prefix;
  const after = suffix && !/^\s/.test(suffix) ? ` ${suffix}` : suffix;
  return `${before}${groups[1]}٬${groups[0]}${after}`;
}

export function fixNumberSeparators(line: OcrLine): OcrLine {
  const merged = foldSplitNumbers(line);
  let changed = merged !== line;
  const words = merged.words.map((word, index) => {
    const turned = unreverseEasternAmount(word.text) ?? unreverseThousands(word.text);
    if (turned && line.direction === OcrDirection.RightToLeft) return (changed = true), { ...word, text: turned };
    const latin = toLatin(word.text);
    if (!/^\d+$/.test(latin)) return word;
    const dmy = DATE_DMY.exec(latin);
    if (dmy && validDate(Number(dmy[1]), Number(dmy[2]), Number(dmy[3])))
      return (changed = true), { ...word, text: sameDigits(`${dmy[1]}/${dmy[2]}/${dmy[3]}`, word, line) };
    const ymd = DATE_YMD.exec(latin);
    if (ymd && validDate(Number(ymd[3]), Number(ymd[2]), Number(ymd[1])))
      return (changed = true), { ...word, text: sameDigits(`${ymd[1]}/${ymd[2]}/${ymd[3]}`, word, line) };
    const beside = [merged.words[index - 1], merged.words[index + 1]].some(other => other && CURRENCY_WORD.test(other.text));
    if (beside && latin.length >= AMOUNT_MIN_DIGITS) {
      const decimal = latin.length >= 7 ? LATIN_AMOUNT_DECIMAL.exec(latin) : null;
      const shaped =
        decimal && decimal[1].length >= 4
          ? `${decimal[1].replace(/\B(?=(\d{3})+$)/g, ',')}.${decimal[2]}`
          : latin.replace(/\B(?=(\d{3})+$)/g, ',');
      return (changed = true), { ...word, text: sameDigits(shaped, word, line) };
    }
    return word;
  });
  return changed ? rebuilt(merged, words) : merged;
}
