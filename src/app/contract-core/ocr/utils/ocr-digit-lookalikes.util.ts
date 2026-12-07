import { DIGIT_LOOKALIKES, IBAN_DIGIT_SHARE, IBAN_LOOSE_SHAPE, IBAN_SHAPE } from '../constants/ocr-digit-lookalikes.constants';

const isDigit = (char: string | undefined): boolean => char !== undefined && char >= '0' && char <= '9';

/** The separators inside a written number or date: 2026-11-14, 14/11/2026, 1.250, 10:30. */
const NUMBER_SEPARATOR = /[-/.:]/;

/** True when a digit stands right before position i, or a separator does with a digit before it ("11-l4"). */
const afterDigit = (chars: readonly string[], i: number): boolean =>
  isDigit(chars[i - 1]) || (NUMBER_SEPARATOR.test(chars[i - 1] ?? '') && isDigit(chars[i - 2]));

/** True when a digit or another look-alike follows position i, directly or after a separator ("14/ll/2026"). */
const beforeDigit = (chars: readonly string[], i: number): boolean =>
  isDigit(chars[i + 1]) ||
  DIGIT_LOOKALIKES[chars[i + 1]] !== undefined ||
  (NUMBER_SEPARATOR.test(chars[i + 1] ?? '') && isDigit(chars[i + 2]));

/**
 * Puts right letters that stand for digits inside a number. An O, I, l, S, B or Z is a digit when a
 * digit stands before it (directly, or across a date or number separator: "11-l4") and a digit or
 * another look-alike comes after it ("12O45", "14/ll/2026"), and so is the last of a run of
 * look-alikes that began after a digit ("1SO"). A single look-alike at either end of a number ("2B",
 * "O12") is left alone, as are words without digits. In an account number (IBAN: two letters, two
 * check digits, then mostly digits) every such letter in the account part is a digit, and so is a
 * look-alike letter read for one of the two check digits ("SAO3..." for "SA03..."). O(length).
 */
export function fixDigitLookalikes(word: string): string {
  if (word.length < 3 || !/\d/.test(word)) return word;
  const chars = word.split('');
  let from = 1;
  let all = false;
  let changed = false;
  if (IBAN_SHAPE.test(word) || IBAN_LOOSE_SHAPE.test(word)) {
    const body = chars.slice(4);
    all = body.filter(isDigit).length / body.length >= IBAN_DIGIT_SHARE;
    from = 4;
    if (all) {
      for (const at of [2, 3]) {
        const digit = DIGIT_LOOKALIKES[chars[at]];
        if (digit) {
          chars[at] = digit;
          changed = true;
        }
      }
    }
  }
  let previousFixed = false;
  for (let i = Math.max(1, from); i < chars.length; i++) {
    const digit = DIGIT_LOOKALIKES[chars[i]];
    if (!digit) {
      previousFixed = false;
      continue;
    }
    const between: boolean = afterDigit(chars, i) && (beforeDigit(chars, i) || previousFixed);
    previousFixed = all || between;
    if (previousFixed) {
      chars[i] = digit;
      changed = true;
    }
  }
  return changed ? chars.join('') : word;
}
