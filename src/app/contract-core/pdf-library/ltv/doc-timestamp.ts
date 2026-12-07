/**
 * Prepares a document timestamp (PAdES, /SubFilter /ETSI.RFC3161) without any key or network
 * call: an invisible signature field whose value reserves room for the token is appended as an
 * incremental update; the caller sends `digest()` to the backend, which asks the timestamp
 * authority, and writes the returned token with `inject`.
 */
import { PdfDocument } from '../document';
import { SaveMode } from '../enums/save-mode.enum';
import { PdfArray, PdfDict, PdfHexString, PdfNumber, PdfRef } from '../objects';
import { ascii, indexOfBytes } from '../parser';
import { walkFormFields } from '../signatures/fields';
import { digest as webDigest } from '../signatures/digest';
import { HashName } from '../enums/signatures-hash-name.enum';
import { SignatureSubFilter } from '../enums/signatures-signature-sub-filter.enum';
import { LtvErrorCode } from '../enums/ltv-error-code.enum';
import { TimestampKind } from '../enums/ltv-timestamp-kind.enum';
import { PdfLtvError } from './ltv.errors';
import { LTV_LIMITS } from '../constants/ltv.constants';
import type { DocumentTimestampOptions, PreparedDocumentTimestamp } from '../types/ltv.types';
import { parseTimestampToken, reportTimestamp } from './timestamp';
import type { Hole } from '../models/ltv-hole.model';

const DEFAULT_PLACEHOLDER = 16384;
const RANGE_PLACEHOLDER = 9_999_999_999;
const HEX = '0123456789ABCDEF';
function missing(): PdfLtvError {
  return new PdfLtvError(
    LtvErrorCode.PlaceholderNotFound,
    'The timestamp placeholder was not found in the saved file'
  );
}

function locatePlaceholder(bytes: Uint8Array, from: number, objectNumber: number): Hole {
  const marker = ascii(`${objectNumber} 0 obj`);
  let objAt = -1;
  for (let at = from; objAt < 0; ) {
    const found = indexOfBytes(bytes, marker, at);
    if (found < 0) throw missing();
    if (found === 0 || bytes[found - 1] === 0x0a || bytes[found - 1] === 0x0d) objAt = found;
    at = found + 1;
  }
  const endObj = indexOfBytes(bytes, ascii('endobj'), objAt);
  if (endObj < 0) throw missing();
  const rangeKey = indexOfBytes(bytes, ascii('/ByteRange ['), objAt, endObj);
  const contentsKey = indexOfBytes(bytes, ascii('/Contents <'), objAt, endObj);
  if (rangeKey < 0 || contentsKey < 0) throw missing();
  const rangeAt = rangeKey + '/ByteRange '.length;
  const rangeEnd = indexOfBytes(bytes, ascii(']'), rangeAt, endObj) + 1;
  const holeStart = contentsKey + '/Contents '.length;
  const holeEnd = indexOfBytes(bytes, ascii('>'), holeStart, endObj) + 1;
  if (rangeEnd <= 0 || holeEnd <= 0) throw missing();
  return { rangeAt, rangeEnd, holeStart, holeEnd };
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, '');
  if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2) {
    throw new PdfLtvError(
      LtvErrorCode.InvalidHex,
      'The token is not an even-length hexadecimal string'
    );
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function freeName(taken: ReadonlySet<string>): string {
  let n = 1;
  while (taken.has(`Timestamp${n}`)) n++;
  return `Timestamp${n}`;
}

async function open(input: Uint8Array | PdfDocument): Promise<PdfDocument> {
  let doc =
    input instanceof PdfDocument ? input : await PdfDocument.load(input, { updateMetadata: false });
  if (doc.isEncrypted) {
    throw new PdfLtvError(
      LtvErrorCode.Encrypted,
      'Encrypted documents cannot be prepared for a timestamp'
    );
  }
  if (!doc.canSaveIncrementally) {
    if (doc.isSigned()) {
      throw new PdfLtvError(
        LtvErrorCode.CannotAppend,
        'The signed file has a damaged index; rewriting it would break its signatures'
      );
    }
    doc = await PdfDocument.load(await doc.save(), { updateMetadata: false });
  }
  return doc;
}

function attachField(
  doc: PdfDocument,
  pageIndex: number,
  fieldName: string,
  valueRef: PdfRef
): void {
  const context = doc.context;
  const page = doc.getPage(pageIndex);
  const appearance = context.register(
    context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 0, 0] })
  );
  const widgetRef = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: PdfHexString.fromText(fieldName),
      V: valueRef,
      F: 132,
      Rect: [0, 0, 0, 0],
      P: page.ref,
      AP: { N: appearance },
    })
  );
  const annotsRaw = page.node.get('Annots');
  const annots = context.lookupMaybe(annotsRaw, PdfArray);
  if (annots) {
    annots.push(widgetRef);
    if (annotsRaw instanceof PdfRef) context.markDirty(annotsRaw.objectNumber);
  } else {
    page.node.set('Annots', context.obj([widgetRef]));
  }
  context.markDirty(page.ref.objectNumber);

  const catalog = doc.catalog;
  const rootRef = context.trailerInfo.Root;
  const formRaw = catalog.get('AcroForm');
  let form = context.lookupMaybe(formRaw, PdfDict);
  if (!form) {
    form = context.obj({ Fields: [] });
    catalog.set('AcroForm', context.register(form));
  } else if (formRaw instanceof PdfRef) {
    context.markDirty(formRaw.objectNumber);
  }
  if (rootRef instanceof PdfRef) context.markDirty(rootRef.objectNumber);
  const fieldsRaw = form.get('Fields');
  const fields = context.lookupMaybe(fieldsRaw, PdfArray);
  if (fields) {
    fields.push(widgetRef);
    if (fieldsRaw instanceof PdfRef) context.markDirty(fieldsRaw.objectNumber);
  } else {
    form.set('Fields', context.obj([widgetRef]));
  }
  form.set('SigFlags', PdfNumber.of((form.number('SigFlags') ?? 0) | 3));
}

/**
 * Appends a document-timestamp field with an empty placeholder and returns what is needed to
 * have it filled. Accepts the file bytes or a loaded document (whose pending edits are written
 * in the same update). Throws {@link PdfLtvError}.
 */
export async function prepareDocumentTimestamp(
  input: Uint8Array | PdfDocument,
  options: DocumentTimestampOptions = {}
): Promise<PreparedDocumentTimestamp> {
  const size = options.placeholderBytes ?? DEFAULT_PLACEHOLDER;
  if (
    !Number.isInteger(size) ||
    size < LTV_LIMITS.minPlaceholderBytes ||
    size > LTV_LIMITS.maxPlaceholderBytes
  ) {
    throw new PdfLtvError(
      LtvErrorCode.PlaceholderSize,
      `The placeholder must be ${LTV_LIMITS.minPlaceholderBytes} to ${LTV_LIMITS.maxPlaceholderBytes} bytes`
    );
  }
  const doc = await open(input);
  const pageCount = doc.getPageCount();
  if (pageCount === 0)
    throw new PdfLtvError(
      LtvErrorCode.NoPages,
      'The document has no page to hold the timestamp field'
    );
  const pageIndex = options.pageIndex ?? 0;
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
    throw new PdfLtvError(LtvErrorCode.NoPages, `Page ${pageIndex} does not exist`);
  }
  const taken = new Set(walkFormFields(doc).map(field => field.name));
  const fieldName = options.fieldName ?? freeName(taken);
  if (taken.has(fieldName)) {
    throw new PdfLtvError(
      LtvErrorCode.FieldNameTaken,
      `A field named "${fieldName}" already exists`
    );
  }
  const context = doc.context;
  const valueRef = context.register(
    context.obj({
      Type: 'DocTimeStamp',
      Filter: 'Adobe.PPKLite',
      SubFilter: SignatureSubFilter.Rfc3161,
      V: 0,
      ByteRange: [0, RANGE_PLACEHOLDER, RANGE_PLACEHOLDER, RANGE_PLACEHOLDER],
      Contents: PdfHexString.fromBytes(new Uint8Array(size)),
    })
  );
  attachField(doc, pageIndex, fieldName, valueRef);

  const originalLength = context.bytes.length;
  const pdf = (await doc.save({ mode: SaveMode.Incremental, addDefaultPage: false })).slice();
  const where = locatePlaceholder(pdf, originalLength, valueRef.objectNumber);
  const byteRange: [number, number, number, number] = [
    0,
    where.holeStart,
    where.holeEnd,
    pdf.length - where.holeEnd,
  ];
  const rangeText = `[${byteRange.join(' ')}`;
  const slot = where.rangeEnd - where.rangeAt;
  if (rangeText.length + 1 > slot) throw missing();
  const patched = rangeText.padEnd(slot - 1, ' ') + ']';
  for (let i = 0; i < slot; i++) pdf[where.rangeAt + i] = patched.charCodeAt(i);

  const signedBytes = new Uint8Array(byteRange[1] + byteRange[3]);
  signedBytes.set(pdf.subarray(0, byteRange[1]));
  signedBytes.set(pdf.subarray(byteRange[2]), byteRange[1]);
  const capacity = (where.holeEnd - where.holeStart - 2) / 2;
  return {
    pdf,
    byteRange,
    placeholderBytes: capacity,
    fieldName,
    signedBytes,
    digest: (hash: HashName = HashName.Sha256) => webDigest(hash, [signedBytes]),
    check: async token =>
      reportTimestamp(TimestampKind.Document, parseTimestampToken(token), [signedBytes]),
    inject(token: string | Uint8Array): Uint8Array {
      const der = typeof token === 'string' ? hexToBytes(token) : token;
      if (der.length > capacity) {
        throw new PdfLtvError(
          LtvErrorCode.TokenTooLarge,
          `The token is ${der.length} bytes; the placeholder holds ${capacity}`
        );
      }
      parseTimestampToken(der);
      const out = pdf.slice();
      const start = where.holeStart + 1;
      for (let i = 0; i < der.length; i++) {
        out[start + i * 2] = HEX.charCodeAt(der[i] >> 4);
        out[start + i * 2 + 1] = HEX.charCodeAt(der[i] & 15);
      }
      return out;
    },
  };
}
