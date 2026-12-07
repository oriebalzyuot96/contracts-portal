import { toLatinDigits } from '../editor-port/page-range.util';

/** A whole number typed in Latin or Arabic digits; null for anything else (including empty). */
export function parseWholeNumber(text: string): number | null {
  const cleaned = toLatinDigits(text).trim();
  return /^\d{1,10}$/.test(cleaned) ? Number(cleaned) : null;
}
