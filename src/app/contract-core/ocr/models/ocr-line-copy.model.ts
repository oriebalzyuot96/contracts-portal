import type { OcrBox } from './ocr-box.model';
import type { OcrImage } from './ocr-image.model';

/** A changed copy of a line's picture: where its top-left corner sits on the page, and the line's box inside it. */
export interface OcrLineCopy {
  readonly image: OcrImage;
  readonly x: number;
  readonly y: number;
  readonly box: OcrBox;
}
