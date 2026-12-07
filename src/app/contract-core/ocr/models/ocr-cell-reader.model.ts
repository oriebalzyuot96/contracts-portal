import type { OcrBox } from './ocr-box.model';
import type { OcrLine } from './ocr-line.model';

/** Reads one small crop of the page again (for example at a larger scale); null when nothing was read. */
export interface OcrCellReader {
  read(box: OcrBox): OcrLine | null;
}
