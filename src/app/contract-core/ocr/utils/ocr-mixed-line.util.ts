import { SAME_WORD_OVERLAP, STRONG_LATIN_WORD, SUSPICIOUS_GAP, WEAK_WORD } from '../constants/ocr-mixed-line.constants';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrWord } from '../models/ocr-word.model';
import { inReadingOrder } from './ocr-reading-order.util';

const LATIN_TOKEN = /^[A-Za-z0-9.,:;/%$()\-+@#&'"[\]{}]+$/;
const ARABIC_LETTER = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const LATIN_LETTER = /[A-Za-z]/;

/** A Latin, digit, or JSON token: brackets and quotes may wrap it, and it holds no Arabic letter. */
export const isLatinWord = (text: string): boolean => LATIN_TOKEN.test(text) && /[A-Za-z0-9]/.test(text) && !ARABIC_LETTER.test(text);
export const hasArabicLetters = (text: string): boolean => ARABIC_LETTER.test(text);

function overlap(a: OcrWord, b: OcrWord): number {
  const shared = Math.min(a.box.x + a.box.width, b.box.x + b.box.width) - Math.max(a.box.x, b.box.x);
  return shared <= 0 ? 0 : shared / Math.min(a.box.width, b.box.width);
}

/**
 * True when an Arabic reading of a line may have missed Latin words or digits: it has a weak
 * word, or a gap between words (or at either end of the line) wide enough to hold a word.
 */
export function mayHideWords(line: OcrLine): boolean {
  if (line.words.some(word => word.confidence < WEAK_WORD)) return true;
  const words = line.words.slice().sort((a, b) => a.box.x - b.box.x);
  const limit = SUSPICIOUS_GAP * line.box.height;
  let edge = line.box.x;
  for (const word of words) {
    if (word.box.x - edge > limit) return true;
    edge = word.box.x + word.box.width;
  }
  return line.box.x + line.box.width - edge > limit;
}

const MIXED_SCRIPTS = /[\u0600-\u06ff]/;

/** Extra Latin reads for a weak Arabic line, or any line that already mixes Arabic and English. */
export function needsLatinRescue(line: OcrLine): boolean {
  if (MIXED_SCRIPTS.test(line.text) && /[A-Za-z]/.test(line.text)) return true;
  const weakWord = line.words.some(word => word.confidence < WEAK_WORD);
  if (!weakWord && line.confidence >= 0.9) return false;
  return mayHideWords(line);
}

/**
 * A Latin token replaces the words under it when each of them is weak, or is not a solid Arabic
 * word and the Latin reading is at least as sure. A confident Arabic word stays.
 */
function latinReplaces(candidate: OcrWord, rivals: readonly OcrWord[]): boolean {
  return rivals.every(word => {
    if (word.confidence < WEAK_WORD) return true;
    if (hasArabicLetters(word.text) && !LATIN_LETTER.test(word.text)) return false;
    return candidate.confidence >= word.confidence;
  });
}

/**
 * Merges two readings of one mixed line: the Arabic reading keeps its words, and confident Latin
 * or digit words of the second reading fill the places the Arabic reading left empty or read
 * weakly (dates, amounts, names, reference numbers, JSON). Words are then put in reading order for the
 * line's direction. O(n log n) for the sort; the overlap test is over neighbours only in practice.
 */
export function mergeMixedLine(arabic: OcrLine, latin: OcrLine | null, accept: (text: string) => boolean): OcrLine {
  if (!latin) return arabic;
  const candidates = latin.words.filter(word => word.confidence >= STRONG_LATIN_WORD && accept(word.text));
  if (!candidates.length) return arabic;
  const kept: OcrWord[] = [];
  const dropped = new Set<OcrWord>();
  for (const candidate of candidates) {
    const rivals = arabic.words.filter(word => overlap(word, candidate) >= SAME_WORD_OVERLAP);
    if (latinReplaces(candidate, rivals)) {
      rivals.forEach(word => dropped.add(word));
      kept.push(candidate);
    }
  }
  if (!kept.length) return arabic;
  const merged = [...arabic.words.filter(word => !dropped.has(word)), ...kept];
  const sorted = inReadingOrder({ ...arabic, words: merged, text: merged.map(word => word.text).join(' ') });
  let weakest = 1;
  for (const word of sorted.words) weakest = Math.min(weakest, word.confidence);
  return { ...sorted, confidence: weakest };
}
