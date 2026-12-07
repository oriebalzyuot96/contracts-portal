import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrImage } from './ocr-image.model';
import type { OcrLine } from './ocr-line.model';

export interface OcrPageResult {
  readonly width: number;
  readonly height: number;
  /** Degrees the page was turned clockwise to level its text before recognition. */
  readonly skewDegrees: number;
  readonly direction: OcrDirection;
  /** Lines in reading order. */
  readonly lines: readonly OcrLine[];
  readonly elapsedMs: number;
  /** Degrees clockwise the picture was turned before reading; width, height and boxes are those of the turned picture. */
  readonly turnDegrees?: number;
  /** The picture the boxes are in, when asked for with `returnImage`. */
  readonly image?: OcrImage;
}
