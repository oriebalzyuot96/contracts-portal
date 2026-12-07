import type {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNullObject,
  PdfNumber,
  PdfRef,
  PdfString,
} from '../objects';
import type { PdfStream } from '../pdf-stream';

/** Follows references; a document's object table. */
export interface PdfResolver {
  lookup(object: PdfObject | undefined): PdfObject | undefined;
}

export type PdfObject =
  | PdfName
  | PdfNumber
  | PdfString
  | PdfHexString
  | PdfBool
  | PdfNullObject
  | PdfArray
  | PdfDict
  | PdfStream
  | PdfRef;

/** A class of PDF object, as accepted by `lookup` and `instanceof`. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export type PdfType<T extends PdfObject> = Function & { prototype: T };

/** Receives serialized bytes. */
export interface PdfSink {
  ascii(text: string): void;
  bytes(data: Uint8Array): void;
  /** Rewrites references as they are written (used to point duplicates at the copy kept). */
  remap?(ref: PdfRef): PdfRef;
}
