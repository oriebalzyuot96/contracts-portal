import type { OcrImage } from './ocr-image.model';
import type { OcrLine } from './ocr-line.model';
import type { OcrShape } from './ocr-shape.model';

/** A strategy that finds drawn shapes on a page; text lines are passed so letters are not mistaken for shapes. */
export interface OcrShapeDetector {
  detect(image: OcrImage, lines: readonly OcrLine[]): OcrShape[];
}
