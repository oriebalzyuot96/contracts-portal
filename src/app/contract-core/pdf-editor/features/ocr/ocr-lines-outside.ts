import { INSIDE_SHARE } from '../../../ocr/constants/ocr-layout.constants';
import type { OcrBox } from '../../../ocr/models/ocr-box.model';
import type { OcrPageResult } from '../../../ocr/models/ocr-page-result.model';
import { insideShare } from '../../../ocr/utils/ocr-box.util';

/**
 * The page result without the lines that lie inside any of the boxes. Used for tables that are
 * redrawn with real text, so the same words are not written a second time as hidden text.
 * O(lines x boxes), and a page has few boxes.
 */
export function withoutLinesIn(result: OcrPageResult, boxes: readonly OcrBox[]): OcrPageResult {
  if (!boxes.length) return result;
  return { ...result, lines: result.lines.filter(line => !boxes.some(box => insideShare(line.box, box) >= INSIDE_SHARE)) };
}
