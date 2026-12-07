import type { OcrBox } from './ocr-box.model';
import type { OcrImage } from './ocr-image.model';

/** What the orientation check asks of the engine: where text lines are, and how well one reads. */
export interface OcrTurnProbe {
  /** Boxes of the text lines found on a small copy of the picture. */
  lines(image: OcrImage): OcrBox[];
  /** Confidence (0..1) of reading the line in `box` of `image`. */
  confidence(image: OcrImage, box: OcrBox): number;
}
