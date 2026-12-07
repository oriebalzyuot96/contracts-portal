import type { OcrBox } from './ocr-box.model';

/** The filled region of one series of an area chart. */
export interface OcrAreaMark {
  /** Index of the colour class the region belongs to. */
  readonly series: number;
  readonly colour: number;
  readonly box: OcrBox;
  /** The y of the top of the fill in every column of the box, left to right; -1 where the column does not stand on the bottom edge. */
  readonly tops: Int32Array;
}
