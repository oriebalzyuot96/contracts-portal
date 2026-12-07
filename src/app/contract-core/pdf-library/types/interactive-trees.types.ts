import type { PdfHexString, PdfObject, PdfString } from '../objects';

export interface TreeReadResult<K> {
  entries: [K, PdfObject][];
  /** True when a ceiling cut the walk short or a cycle was skipped. */
  truncated: boolean;
}

/** A name tree key as written: text (encoded on write) or the original string object, kept byte for byte. */
export type NameTreeKey = string | PdfString | PdfHexString;

export interface NameTreeEntry {
  /** The key decoded as a text string. */
  name: string;
  /** The key object as the file has it. */
  key: PdfString | PdfHexString;
  value: PdfObject;
}

export interface NameTreeEntries {
  entries: NameTreeEntry[];
  truncated: boolean;
}
