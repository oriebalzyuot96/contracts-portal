import type { DocxListFormat } from '../types/docx-list-format.types';

/** What a list marker such as "1.", "(a)" or a bullet says. */
export interface DocxListMarker {
  readonly format: DocxListFormat;
  readonly value: number;
  /** The punctuation before and after the number: "(" and ")" for "(1)". */
  readonly open: string;
  readonly close: string;
  /** How many numbers the marker holds: 2 for "1.1". */
  readonly depth: number;
  readonly bullet: string;
  /** Marked by a letter, numeral or dash only: an item only beside other items of its kind. */
  readonly weak: boolean;
}
