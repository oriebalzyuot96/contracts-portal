/**
 * SASLprep (RFC 4013), the profile of stringprep that ISO 32000-2 asks for before a password
 * takes part in the R6 key derivation: map odd spaces to a space, drop characters "commonly
 * mapped to nothing", normalise with NFKC, then refuse prohibited characters. The bidirectional
 * rule is optional here: readers such as pdf.js and qpdf do not apply it, and a password mixing
 * Arabic and Latin letters is common enough that refusing it by default would lock users out.
 */
import { ProtectErrorCode } from '../enums/protect-error-code.enum';
import { PdfProtectError } from './errors';
import { PROTECT_LIMITS } from '../constants/protect.constants';
import type { PasswordPrepOptions } from '../types/protect.types';
import type { Range } from '../types/protect-range.types';
/** RFC 3454 table C.1.2: non-ASCII space characters, mapped to U+0020. */
const NON_ASCII_SPACE: readonly Range[] = [
  [0x00a0, 0x00a0],
  [0x1680, 0x1680],
  [0x2000, 0x200a],
  [0x202f, 0x202f],
  [0x205f, 0x205f],
  [0x3000, 0x3000],
];
/** RFC 3454 table B.1: characters commonly mapped to nothing. */
const MAPPED_TO_NOTHING: readonly Range[] = [
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x1806, 0x1806],
  [0x180b, 0x180d],
  [0x200b, 0x200d],
  [0x2060, 0x2060],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
];
/** RFC 3454 tables C.2.1 to C.9 (C.1.2 is mapped away before). */
const PROHIBITED: readonly Range[] = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x0340, 0x0341],
  [0x06dd, 0x06dd],
  [0x070f, 0x070f],
  [0x180e, 0x180e],
  [0x200e, 0x200f],
  [0x2028, 0x202e],
  [0x2061, 0x2063],
  [0x206a, 0x206f],
  [0x2ff0, 0x2ffb],
  [0xfff9, 0xfffd],
  [0x1d173, 0x1d17a],
  [0xe0001, 0xe0001],
  [0xe0020, 0xe007f],
];
/** Private use, surrogates and unassigned code points (tables C.3 to C.5 and A.1). */
const UNUSABLE = /[\p{Co}\p{Cs}\p{Cn}]/u;

const within = (ranges: readonly Range[], code: number) =>
  ranges.some(([from, to]) => code >= from && code <= to);

/** Step 1 of SASLprep: drop what maps to nothing, turn odd spaces into a space. */
function mapCharacters(input: string): string {
  let out = '';
  for (const point of input) {
    const code = point.codePointAt(0) ?? 0;
    if (within(MAPPED_TO_NOTHING, code)) continue;
    out += within(NON_ASCII_SPACE, code) ? ' ' : point;
  }
  return out;
}

function hasProhibited(text: string): boolean {
  for (const point of text) {
    if (within(PROHIBITED, point.codePointAt(0) ?? 0) || UNUSABLE.test(point)) return true;
  }
  return false;
}

const LETTER = /\p{L}/u;

/** Whether a code point sits in a right-to-left block (bidi classes R and AL). */
function inRightToLeftBlock(code: number): boolean {
  return (
    (code >= 0x0590 && code <= 0x08ff) ||
    (code >= 0xfb1d && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff) ||
    (code >= 0x10800 && code <= 0x10fff) ||
    (code >= 0x1e800 && code <= 0x1efff)
  );
}

const isRightToLeftLetter = (point: string | undefined): boolean =>
  point !== undefined && LETTER.test(point) && inRightToLeftBlock(point.codePointAt(0) ?? 0);

/** RFC 3454, section 6: with any right-to-left letter, no left-to-right one, and one at each end. */
function breaksBidiRule(text: string): boolean {
  const points = Array.from(text);
  if (!points.some(isRightToLeftLetter)) return false;
  if (points.some(point => LETTER.test(point) && !isRightToLeftLetter(point))) return true;
  return !isRightToLeftLetter(points[0]) || !isRightToLeftLetter(points[points.length - 1]);
}

function checkLength(input: string): void {
  if (input.length > PROTECT_LIMITS.maxPasswordLength)
    throw new PdfProtectError(ProtectErrorCode.PasswordTooLong, 'The password is too long');
}

/** The SASLprep form of a stored string; throws a {@link PdfProtectError} when it has none. */
export function saslprep(input: string, options: PasswordPrepOptions = {}): string {
  checkLength(input);
  const normalised = mapCharacters(input).normalize('NFKC');
  if (hasProhibited(normalised))
    throw new PdfProtectError(
      ProtectErrorCode.PasswordProhibitedCharacter,
      'The password contains a character passwords may not contain (control, private use or unassigned)'
    );
  if (options.strictBidi && breaksBidiRule(normalised))
    throw new PdfProtectError(
      ProtectErrorCode.PasswordBidi,
      'The password mixes right-to-left and left-to-right letters'
    );
  return normalised;
}

/** A password as the R5 and R6 algorithms take it: SASLprep, UTF-8, at most 127 bytes. */
export function modernPasswordBytes(
  password: string,
  options: PasswordPrepOptions = {}
): Uint8Array {
  const bytes = new TextEncoder().encode(saslprep(password, options));
  return bytes.subarray(0, PROTECT_LIMITS.maxModernPasswordBytes);
}

/**
 * A password as the R2-R4 algorithms take it: one byte per character. Those revisions have no
 * Unicode passwords, so text outside Latin-1 is refused instead of being silently mangled.
 */
export function legacyPasswordBytes(password: string): Uint8Array {
  checkLength(password);
  const bytes = new Uint8Array(password.length);
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i);
    if (code > 0xff)
      throw new PdfProtectError(
        ProtectErrorCode.PasswordNotEncodable,
        'AES-128 protection cannot carry this password; use AES-256 for passwords outside Latin-1'
      );
    bytes[i] = code;
  }
  return bytes;
}
