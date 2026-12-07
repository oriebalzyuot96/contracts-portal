import type { OcrRegionKind } from '../../ocr/enums/ocr-region-kind.enum';

/** A table, chart or shape found on a page that can be redrawn; the person ticks the ones to redraw. */
export interface OcrPdfPart {
  /** Kind, page and position among the parts of that kind on the page. */
  readonly key: string;
  readonly kind: OcrRegionKind;
  readonly page: number;
  /** A short description: the size of a table or chart. */
  readonly label: string;
}
