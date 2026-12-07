import type { OcrBox } from './ocr-box.model';
import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrWord } from './ocr-word.model';

export interface OcrLine {
  readonly text: string;
  readonly box: OcrBox;
  readonly confidence: number;
  readonly direction: OcrDirection;
  /** The line is program text: its text keeps the indentation as leading spaces and reads left to right. */
  readonly code?: boolean;
  /** The line was read from light text on a dark ground (a badge or a filled label). */
  readonly badge?: boolean;
  /** Words in logical order; their boxes are where each word sits on the page. */
  readonly words: readonly OcrWord[];
}
