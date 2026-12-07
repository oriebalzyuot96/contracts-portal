import type { XrefEntry } from './context.types';
import type { XrefEntryKind } from '../enums/xref-entry-kind.enum';
import type { PdfObject } from './objects.types';

export interface WriteOptions {
  /** Pack small objects into object streams (full saves). Default true. */
  useObjectStreams?: boolean;
  /** Objects per object stream. Default 100. */
  objectsPerStream?: number;
  /** Write a classic xref table instead of an xref stream (implied when object streams are off). */
  xrefTable?: boolean;
  /** Header version. */
  version?: string;
  /** Keep one copy of identical fonts, images and other resources. Default true. */
  dedupe?: boolean;
}

/** Encrypts strings and streams of an object about to be written; set when saving an encrypted file. */
export interface ObjectEncryptor {
  encryptObject(object: PdfObject, objectNumber: number, generation: number): Promise<PdfObject>;
}

export interface IncrementalInput {
  /** Object numbers to append, with what to write for each (undefined deletes it). */
  changed: Map<number, PdfObject | undefined>;
  /** Offset of the previous section (the file's startxref). */
  previous: number;
  /** Write an xref stream (when the file's newest section is one) instead of a table. */
  xrefStream: boolean;
  /** Receives the offset of each object written (for signing without searching the output). */
  offsets?: Map<number, number>;
}

/** Where the writer put an object: at an offset, or inside an object stream. */
export type Located = Exclude<XrefEntry, { kind: XrefEntryKind.Free }>;
