/**
 * Checks a signature's /ByteRange: a prefix from the start of the file, a hole that is exactly
 * this signature's hexadecimal /Contents string, and a suffix inside the file.
 */
import { PdfArray, PdfDict, PdfHexString, PdfString } from '../objects';
import { sameBytes } from './der';
import { SignatureProblemCode } from '../enums/signatures-signature-problem-code.enum';
import { SignatureWarningCode } from '../enums/signatures-signature-warning-code.enum';
import type { ReportBuilder } from './report-builder';
import type { ByteRangeCheck } from '../types/signatures-verify.types';

const isHexDigit = (b: number) =>
  (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x46) || (b >= 0x61 && b <= 0x66);
const isPdfSpace = (b: number) =>
  b === 0x20 || b === 0x0a || b === 0x0d || b === 0x09 || b === 0x0c || b === 0x00;
const hexValue = (b: number) => (b <= 0x39 ? b - 0x30 : (b | 0x20) - 0x57);

/** Decodes the hex digits between `start` and `end`, or undefined when anything else is there. */
function decodeHole(bytes: Uint8Array, start: number, end: number): Uint8Array | undefined {
  const out = new Uint8Array(Math.ceil((end - start) / 2));
  let n = 0;
  let high = -1;
  for (let i = start; i < end; i++) {
    const b = bytes[i];
    if (isPdfSpace(b)) continue;
    if (!isHexDigit(b)) return undefined;
    if (high < 0) high = hexValue(b);
    else {
      out[n++] = (high << 4) | hexValue(b);
      high = -1;
    }
  }
  if (high >= 0) out[n++] = high << 4;
  return out.subarray(0, n);
}

function endsRevision(bytes: Uint8Array, end: number): boolean {
  let at = end;
  for (let k = 0; k < 2 && at > 0 && (bytes[at - 1] === 0x0a || bytes[at - 1] === 0x0d); k++) at--;
  const marker = '%%EOF';
  if (at < marker.length) return false;
  for (let k = 0; k < marker.length; k++)
    if (bytes[at - marker.length + k] !== marker.charCodeAt(k)) return false;
  return true;
}

function stripZeros(bytes: Uint8Array): Uint8Array {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return bytes.subarray(0, end);
}

export function checkByteRange(
  bytes: Uint8Array,
  signature: PdfDict,
  maxContents: number,
  out: ReportBuilder
): ByteRangeCheck {
  const array = signature.lookupMaybe('ByteRange', PdfArray);
  if (!array) {
    out.problem(SignatureProblemCode.ByteRangeMissing, 'The signature has no /ByteRange');
    return { ok: false };
  }
  const range = array.size() > 64 ? [] : array.asNumbers();
  if (range.length !== 4 || range.some(n => !Number.isSafeInteger(n) || n < 0)) {
    out.problem(
      SignatureProblemCode.ByteRangeInvalid,
      'The /ByteRange is not four non-negative integers'
    );
    return { ok: false, range: range.filter(Number.isFinite) };
  }
  const [a, b, c, d] = range;
  if (a !== 0 || b < 1 || c <= b + 1 || c + d > bytes.length) {
    out.problem(
      SignatureProblemCode.ByteRangeInvalid,
      'The /ByteRange does not describe a prefix, a hole and a suffix within the file'
    );
    return { ok: false, range };
  }
  if (bytes[b] !== 0x3c || bytes[c - 1] !== 0x3e) {
    out.problem(
      SignatureProblemCode.ByteRangeInvalid,
      'The hole in the /ByteRange is not exactly the hexadecimal /Contents string'
    );
    return { ok: false, range };
  }
  if ((c - b - 2) / 2 > maxContents) {
    out.problem(
      SignatureProblemCode.ContentsTooLarge,
      `The /Contents value is larger than ${maxContents} bytes`
    );
    return { ok: false, range };
  }
  const contents = decodeHole(bytes, b + 1, c - 1);
  if (!contents) {
    out.problem(
      SignatureProblemCode.ByteRangeInvalid,
      'The hole in the /ByteRange holds something other than hexadecimal digits'
    );
    return { ok: false, range };
  }
  const declared = signature.lookup('Contents');
  const declaredBytes =
    declared instanceof PdfHexString || declared instanceof PdfString ? declared.bytes : undefined;
  if (!declaredBytes) {
    out.problem(SignatureProblemCode.ContentsMissing, 'The signature has no /Contents string');
    return { ok: false, range };
  }
  if (!sameBytes(stripZeros(declaredBytes), stripZeros(contents))) {
    out.problem(
      SignatureProblemCode.ContentsMismatch,
      "The bytes excluded by the /ByteRange are not this signature's /Contents"
    );
    return { ok: false, range };
  }
  const end = c + d;
  if (end < bytes.length && !endsRevision(bytes, end)) {
    out.warn(
      SignatureWarningCode.ByteRangeNotAtRevisionEnd,
      'The signed range does not end at the end of a revision (%%EOF)'
    );
  }
  return { ok: true, range, parts: [bytes.subarray(0, b), bytes.subarray(c, end)], contents, end };
}
