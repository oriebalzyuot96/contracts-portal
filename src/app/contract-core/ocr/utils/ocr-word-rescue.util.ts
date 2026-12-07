import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import { knownArabicWord } from './ocr-arabic-lexicon.util';

export interface WordRescueReading {
  readonly text: string;
  readonly box: OcrBox;
  readonly confidence: number;
}

const ARABIC = /[\u0600-\u06ff]/;
const MIN_OVERLAP = 0.45;
const MIN_CONFIDENCE = 0.45;
const MAX_EXTRA_LETTERS = 3;

const forms = (text: string): string => text.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');

function arabicLetters(text: string): string[] {
  return [...forms(text)].filter(char => ARABIC.test(char));
}

/** `short` is read inside `long` in order. Both are already folded to one alef and one ya. */
function subsequence(short: readonly string[], long: readonly string[]): boolean {
  let index = 0;
  for (const char of long) {
    if (char === short[index]) index++;
    if (index === short.length) return true;
  }
  return short.length === 0;
}

function overlap(word: OcrBox, segment: OcrBox): number {
  const shared = Math.min(word.x + word.width, segment.x + segment.width) - Math.max(word.x, segment.x);
  return shared <= 0 ? 0 : shared / Math.min(word.width, segment.width);
}

/**
 * A word the line reader broke, and that is not itself a dictionary word, is replaced when the
 * same ink read on its own is one longer dictionary word that still contains those letters.
 * `الد` read alone as `الولد` is kept. `جد`, already a word, is left alone. O(words × segments).
 */
export function applyWordRescue(line: OcrLine, segments: readonly WordRescueReading[]): OcrLine {
  if (!segments.length) return line;
  let changed = false;
  const words = line.words.map(word => {
    const broken = arabicLetters(word.text);
    if (broken.length < 2 || knownArabicWord(word.text)) return word;
    let best: WordRescueReading | null = null;
    let bestOverlap = MIN_OVERLAP;
    for (const segment of segments) {
      const share = overlap(word.box, segment.box);
      if (share > bestOverlap) {
        bestOverlap = share;
        best = segment;
      }
    }
    if (!best || best.confidence < MIN_CONFIDENCE) return word;
    const parts = best.text.trim().split(/\s+/).filter(part => part.length > 0);
    if (parts.length !== 1) return word;
    const candidate = parts[0];
    const letters = arabicLetters(candidate);
    const extra = letters.length - broken.length;
    if (extra < 1 || extra > MAX_EXTRA_LETTERS) return word;
    if (!subsequence(broken, letters) || !knownArabicWord(candidate)) return word;
    changed = true;
    return { ...word, text: candidate };
  });
  return changed ? { ...line, words, text: words.map(word => word.text).join(' ') } : line;
}
