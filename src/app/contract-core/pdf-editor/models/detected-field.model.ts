import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { PdfRect } from './geometry-pdf-rect.model';

/** A place the document text suggests a field should go: PDF points at scale 1, top-left origin. */
export interface DetectedField extends PdfRect {
  readonly page: number;
  readonly type: FieldType;
  /** The words that suggested it, for the suggestion's badge. */
  readonly label: string;
  /** True when the match is a guess (a bare label, a tick-box glyph), so review lists it first. */
  readonly uncertain?: boolean;
  /** A drawn field that repeats beyond its own page: on every page, or on a range such as "2-10, 15". */
  readonly pages?: DrawnFieldPages;
}

export type DrawnFieldPages =
  | { readonly mode: 'all' }
  | { readonly mode: 'range'; readonly range: string };
