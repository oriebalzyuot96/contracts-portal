const ARABIC_INDIC_ZERO = 0x0660;
const EASTERN_ARABIC_ZERO = 0x06f0;
const ARABIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;
const SEPARATORS = /[,;\u060c\u061b]/;
const RANGE = /^(\d+)(?:[-\u2013](\d+))?$/;

/** Arabic-Indic and Eastern Arabic digits as the Latin ones. */
export function toLatinDigits(text: string): string {
  return text.replace(ARABIC_DIGITS, digit => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= EASTERN_ARABIC_ZERO ? EASTERN_ARABIC_ZERO : ARABIC_INDIC_ZERO));
  });
}

/**
 * Pages named by a range such as `1-3, 5` (1-based, in either digit system, with Latin or Arabic
 * commas), as sorted 0-based indices. Empty text means every page. Null when the text is not a
 * range or names a page the document does not have.
 */
export function parsePageRange(text: string, pageCount: number): number[] | null {
  const cleaned = toLatinDigits(text).replace(/\s+/g, '');
  if (!cleaned) return Array.from({ length: pageCount }, (_, index) => index);
  const pages = new Set<number>();
  for (const part of cleaned.split(SEPARATORS)) {
    const match = RANGE.exec(part);
    if (!match) return null;
    const first = Number(match[1]);
    const last = match[2] === undefined ? first : Number(match[2]);
    if (first < 1 || last < first || last > pageCount) return null;
    for (let page = first; page <= last; page++) pages.add(page - 1);
  }
  return [...pages].sort((a, b) => a - b);
}
