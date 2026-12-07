import { IBAN_LOOSE_DIGIT_SHARE, IBAN_LOOSE_PREFIX, IBAN_MAX_LENGTH, IBAN_MIN_LENGTH, IBAN_PREFIX } from '../constants/ocr-iban.constants';

/** A word that starts an account number: two letters and two digits, or the same with a misread check digit in a word that is mostly digits. */
function startsIban(word: string): boolean {
  if (IBAN_PREFIX.test(word)) return true;
  if (!IBAN_LOOSE_PREFIX.test(word)) return false;
  return word.replace(/[^0-9]/g, '').length / word.length >= IBAN_LOOSE_DIGIT_SHARE;
}

/** True when the text, spaces ignored, passes the ISO 7064 mod-97 check of an account number. O(length). */
export function isValidIban(text: string): boolean {
  const iban = text.replace(/\s+/g, '').toUpperCase();
  if (iban.length < IBAN_MIN_LENGTH || iban.length > IBAN_MAX_LENGTH || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
  let remainder = 0;
  for (const char of iban.slice(4) + iban.slice(0, 4)) {
    const digits = char >= '0' && char <= '9' ? char : String(char.charCodeAt(0) - 55);
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/**
 * The length, in characters of the run, of its shortest leading groups (split on single spaces)
 * that joined pass the check; null when no join up to the longest account number passes. O(length).
 */
export function joinedIbanLength(run: string): number | null {
  let joined = '';
  let end = 0;
  for (const group of run.split(' ')) {
    end += (joined ? 1 : 0) + group.length;
    joined += group;
    if (joined.length > IBAN_MAX_LENGTH) return null;
    if (isValidIban(joined)) return end;
  }
  return null;
}

/**
 * The index ranges [from, to) of the words of a line that look like an account number and fail the
 * check: a word that starts with two letters and two digits, together with the words after it that
 * are only letters and digits, up to the longest length an account number has. A range that passes
 * the check at any length between the shortest and longest is not reported. The text is never
 * changed; the caller marks the words for review. O(words x longest length).
 */
export function invalidIbanRanges(words: readonly string[]): [number, number][] {
  return ibanRanges(words).filter(range => !range.valid).map(range => [range.from, range.to]);
}

/** A run of words that look like an account number, and whether it passes the check. */
export interface IbanRange {
  readonly from: number;
  readonly to: number;
  readonly valid: boolean;
}

/** Every run of words that looks like an account number (see `invalidIbanRanges`), with the result of the check. */
export function ibanRanges(words: readonly string[]): IbanRange[] {
  const found: IbanRange[] = [];
  for (let from = 0; from < words.length; from++) {
    if (!startsIban(words[from])) continue;
    let joined = '';
    let valid = false;
    let last = from;
    for (let to = from; to < words.length && /^[A-Za-z0-9]+$/.test(words[to]); to++) {
      joined += words[to];
      if (joined.length > IBAN_MAX_LENGTH) break;
      last = to;
      if (isValidIban(joined)) {
        valid = true;
        break;
      }
    }
    if (joined.length < IBAN_MIN_LENGTH) continue;
    found.push({ from, to: last + 1, valid });
    from = last;
  }
  return found;
}
