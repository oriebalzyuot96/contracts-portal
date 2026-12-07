import type { OcrBox } from './ocr-box.model';
import { OcrDirection } from '../enums/ocr-direction.enum';

export interface OcrWord {
  /** Text in logical (reading) order. */
  readonly text: string;
  readonly box: OcrBox;
  /** 0..1, the weakest character of the word. */
  readonly confidence: number;
  readonly direction: OcrDirection;
}
