import { PdfDict, PdfRef } from '../objects';
import type { Rect } from '../page';

export interface PageAnnotation {
  readonly ref: PdfRef;
  readonly dict: PdfDict;
  /** In PDF user space. */
  readonly rect: Rect;
  readonly link: boolean;
}
