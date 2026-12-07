import type { OcrLine } from '../models/ocr-line.model';

const digits = (text: string): string[] => text.match(/[\d\u0660-\u0669\u06f0-\u06f9]/g) ?? [];
const letters = (text: string): number => text.match(/[\u0621-\u064A]/g)?.length ?? 0;

/**
 * A sliced re-read of a wide line replaces the first reading when it brings back at least four
 * digits, keeps the Arabic letters, and still contains every digit run of five or more the first
 * reading had. A short fragment such as ٠٦١٤ does not have to survive: it is often the tail of a
 * date the wide read dropped. O(text).
 */
export function richerDigitLine(current: OcrLine, next: OcrLine | null): OcrLine {
  if (!next) return current;
  const have = digits(current.text);
  const got = digits(next.text);
  if (got.length < have.length + 4) return current;
  if (letters(next.text) + 3 < letters(current.text)) return current;
  const longRuns = current.text.match(/[\d\u0660-\u0669\u06f0-\u06f9]{5,}/g) ?? [];
  if (longRuns.some(run => !next.text.includes(run))) return current;
  return next;
}
