import type { OcrImage } from './ocr-image.model';
import type { OcrLine } from './ocr-line.model';
import type { OcrTable } from './ocr-table.model';

/** A strategy that finds tables on a page. Strategies are tried in order and can be replaced. */
export interface OcrTableDetector {
  /**
   * `lines` are the recognised lines of the same image, for strategies that need word boxes.
   * `known` are tables already found by earlier strategies; a new table must not cross them.
   */
  detect(image: OcrImage, lines: readonly OcrLine[], known?: readonly OcrTable[]): OcrTable[];
}
