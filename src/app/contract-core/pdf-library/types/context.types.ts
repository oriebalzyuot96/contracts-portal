import type { XrefEntryKind } from '../enums/xref-entry-kind.enum';
import type { PdfObject } from './objects.types';

/** Where an object of the file lives. */
export type XrefEntry =
  | { readonly kind: XrefEntryKind.Offset; readonly offset: number; readonly generation: number }
  | { readonly kind: XrefEntryKind.Compressed; readonly stream: number; readonly index: number }
  | { readonly kind: XrefEntryKind.Free };

export interface TrailerInfo {
  Root?: PdfObject;
  Info?: PdfObject;
  ID?: PdfObject;
  Encrypt?: PdfObject;
}

/** A JavaScript value `obj()` turns into PDF objects: strings become names, plain objects dictionaries. */
export type PdfLiteral =
  | PdfObject
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly PdfLiteral[]
  | { readonly [key: string]: PdfLiteral };

export interface ObjectStreamIndex {
  data: Uint8Array;
  /** Object number and offset (relative to `data`) of each object, in order. */
  entries: { objectNumber: number; offset: number }[];
}

/** Decrypts strings and streams of a loaded object; set by the security handler. */
export interface ObjectDecryptor {
  decryptObject(object: PdfObject, objectNumber: number, generation: number): PdfObject;
}
