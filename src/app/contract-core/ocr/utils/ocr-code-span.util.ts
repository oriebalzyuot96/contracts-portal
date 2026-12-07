import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrWord } from '../models/ocr-word.model';
import { union } from './ocr-box.util';

const ARABIC = /[\u0600-\u06ff]/;
const LATIN_LETTER = /[A-Za-z]/;

function latinLetters(text: string): number {
  return text.match(/[A-Za-z]/g)?.length ?? 0;
}

/**
 * The braced span of a Latin reading of the same line, when it holds more Latin letters than the
 * Arabic reading kept. Null when there is no braced span. The braces are what make it code rather
 * than an English name already merged into the line.
 */
function braceDebt(text: string): number {
  let open = 0;
  let broken = 0;
  for (const char of text) {
    if (char === '{') open++;
    else if (char === '}') {
      if (open > 0) open--;
      else broken++;
    }
  }
  return open + broken;
}

/** A quote the bidi run carried to the wrong side of a brace: `{status":` is `{"status":`, and `3"}` is `3}`. */
function unmirrorJson(code: string): string {
  return code.replace(/\{([A-Za-z_][A-Za-z0-9_]*)":/g, '{"$1":').replace(/(\d)"\}/g, '$1}');
}

function clearerCode(arabic: string, latin: string): string | null {
  const braced = latin.match(/\{[^{}]{0,120}\}/);
  if (!braced || !/[A-Za-z]/.test(braced[0])) return null;
  const code = unmirrorJson(braced[0]);
  const moreLetters = latinLetters(code) > latinLetters(arabic);
  const cleaner = latinLetters(code) >= latinLetters(arabic) && braceDebt(code) < braceDebt(arabic);
  if (!moreLetters && !cleaner) return null;
  return code;
}

/**
 * Replaces the Latin run inside an Arabic line with a braced span the Latin reader saw more of,
 * such as `{"id": 42, "name": "Ali"}` where the Arabic reader kept `"name": 42,} "id":`.
 * An English name that is already complete is left as it is. O(words).
 */
export function spliceClearerCode(arabic: OcrLine, latin: OcrLine | null): OcrLine {
  if (!latin || arabic.direction !== OcrDirection.RightToLeft) return arabic;
  const code = clearerCode(arabic.text, latin.text);
  if (!code) return arabic;
  let start = arabic.words.findIndex(word => LATIN_LETTER.test(word.text) && !ARABIC.test(word.text));
  if (start < 0) return arabic;
  while (start > 0 && !ARABIC.test(arabic.words[start - 1].text)) start--;
  let end = start;
  while (end + 1 < arabic.words.length && !ARABIC.test(arabic.words[end + 1].text)) end++;
  const span = arabic.words.slice(start, end + 1);
  const token: OcrWord = { ...span[0], text: code, box: union(span.map(word => word.box)) };
  const words = [...arabic.words.slice(0, start), token, ...arabic.words.slice(end + 1)];
  return { ...arabic, words, text: words.map(word => word.text).join(' ') };
}
