import type { OcrBox } from './ocr-box.model';

/** One piece of a long line, and whether the cut before it fell on a real space (false: inside a word, or the first piece). */
export interface OcrLinePiece {
  readonly box: OcrBox;
  readonly spaceBefore: boolean;
  /** The empty stretch the cut fell in, as a multiple of the typical gap between glyphs of the line (0 for the first piece and for a plain cut). */
  readonly gapRatio?: number;
}
