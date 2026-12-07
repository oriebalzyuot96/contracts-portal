import type { PdfDict, PdfObject } from '../objects';

export interface InlineImage {
  /** The image dictionary with abbreviations as written (`/W`, `/F`, ...). */
  readonly dict: PdfDict;
  /** The encoded sample bytes between `ID` and `EI`. */
  readonly data: Uint8Array;
}

export interface ContentOp {
  readonly op: string;
  readonly operands: PdfObject[];
  /** Set on `BI` operations. */
  readonly inline?: InlineImage;
}

export interface ParsedContent {
  readonly ops: ContentOp[];
  readonly warnings: string[];
  /** The stream had more operators than were read. */
  readonly truncated: boolean;
}
