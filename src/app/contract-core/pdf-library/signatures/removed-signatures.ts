/**
 * Finds signatures that an earlier revision of the file carried and the final revision no longer
 * lists, so a file whose signature field was dropped by an update is not taken for one that was
 * never signed.
 */
import { PdfDocument } from '../document';
import { PdfEncryptedError, PdfLimitError, PdfParseError, PdfTypeError } from '../errors';
import { PdfArray } from '../objects';
import { ascii, indexOfBytes } from '../parser';
import { findSignatureFields } from './fields';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import type { RemovedSignature } from '../types/signatures-verify.types';

const EOF_MARKER = ascii('%%EOF');

/** Ends of the revisions before the last one: just past each `%%EOF` and its line end. */
function earlierRevisionEnds(bytes: Uint8Array): number[] {
  const ends: number[] = [];
  for (let at = indexOfBytes(bytes, EOF_MARKER, 0); at >= 0; ) {
    let end = at + EOF_MARKER.length;
    if (bytes[end] === 0x0d) end++;
    if (bytes[end] === 0x0a) end++;
    ends.push(end);
    at = indexOfBytes(bytes, EOF_MARKER, at + EOF_MARKER.length);
  }
  ends.pop();
  return ends.slice(-SIGNATURE_LIMITS.maxRevisionsScanned);
}

function isReadError(error: unknown): boolean {
  return (
    error instanceof PdfParseError ||
    error instanceof PdfLimitError ||
    error instanceof PdfEncryptedError ||
    error instanceof PdfTypeError
  );
}

/**
 * Signatures present in an earlier revision whose byte range is not among `listed` (the byte
 * ranges of the signatures the final revision has).
 */
export async function findRemovedSignatures(
  bytes: Uint8Array,
  listed: readonly (readonly number[] | undefined)[]
): Promise<RemovedSignature[]> {
  const known = new Set(listed.filter(r => !!r).map(r => r!.join(' ')));
  const removed = new Map<string, RemovedSignature>();
  for (const end of earlierRevisionEnds(bytes)) {
    try {
      const revision = await PdfDocument.load(bytes.subarray(0, end), {
        updateMetadata: false,
        ignoreEncryption: true,
      });
      if (!revision.loadReport || revision.loadReport.startXref < 0) continue;
      for (const field of findSignatureFields(revision)) {
        const range = field.signature?.lookupMaybe('ByteRange', PdfArray);
        if (!range || range.size() > 16) continue;
        const byteRange = range.asNumbers();
        const key = byteRange.join(' ');
        if (known.has(key) || removed.has(key)) continue;
        removed.set(key, { fieldName: field.name, byteRange, revisionLength: end });
      }
    } catch (error) {
      if (!isReadError(error)) throw error;
    }
  }
  return [...removed.values()];
}
