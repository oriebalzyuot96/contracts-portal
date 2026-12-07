import type { OcrInkMask } from './ocr-ink-mask.model';

/** One series colour found in a region: its mean colour, the pixels that carry it and how many there are. */
export interface OcrColourClass {
  readonly colour: number;
  readonly mask: OcrInkMask;
  readonly count: number;
}
