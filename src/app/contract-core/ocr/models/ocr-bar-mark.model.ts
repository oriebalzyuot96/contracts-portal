import type { OcrBox } from './ocr-box.model';

/** One solid rectangle of a series colour: a bar of a bar or column chart. */
export interface OcrBarMark {
  readonly box: OcrBox;
  readonly colour: number;
  /** Index of the colour class the bar belongs to. */
  readonly series: number;
}
