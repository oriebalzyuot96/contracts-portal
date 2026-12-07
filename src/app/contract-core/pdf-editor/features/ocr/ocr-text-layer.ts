import { OcrDirection } from '../../../ocr/enums/ocr-direction.enum';
import type { OcrLine } from '../../../ocr/models/ocr-line.model';
import type { OcrPageResult } from '../../../ocr/models/ocr-page-result.model';
import { TextAlign } from '../../enums/text-align.enum';
import type { PageOverlay } from '../../models/page-ops-page-overlay.model';
import { OverlayTextMode } from '../../enums/text-replace-overlay-text-mode.enum';
import type { OverlayText } from '../../types/text-replace.types';
import { BLACK, COVER_MARGIN, GLYPH_RATIO, MIN_SIZE, PAPER } from '../../constants/ocr-text-layer.constants';
import type { OcrPageSize } from '../../models/ocr-page-size.model';

function lineText(line: OcrLine): string {
  return line.words
    .map(word => word.text)
    .join(' ')
    .trim();
}

function toOverlayText(line: OcrLine, scale: number, font: Uint8Array, visible: boolean): OverlayText | null {
  const text = lineText(line);
  if (!text) return null;
  const height = line.box.height * scale;
  return {
    mode: visible ? OverlayTextMode.Visible : OverlayTextMode.Hidden,
    font,
    text,
    rect: { x: line.box.x * scale, y: line.box.y * scale, width: line.box.width * scale, height },
    size: Math.max(MIN_SIZE, height * GLYPH_RATIO),
    lineHeight: 1,
    color: BLACK,
    rtl: line.direction === OcrDirection.RightToLeft,
    align: TextAlign.Start,
    indent: 0,
    ...(visible ? { fit: true } : {}),
  };
}

/**
 * One text item per recognised line, in reading order, in shown-page points. By default the text is
 * invisible over the page picture (a searchable layer). With `visible` each line becomes real text
 * the person can select, edit and delete: a patch of paper colour first hides the scanned words
 * under it, then the text is drawn there. The picture itself is left in the file.
 */
export function ocrTextOverlays(
  pageIndex: number,
  result: OcrPageResult,
  pageSize: OcrPageSize,
  font: Uint8Array,
  visible = false
): PageOverlay[] {
  const scale = pageSize.width / result.width;
  const items: PageOverlay[] = [];
  for (const line of result.lines) {
    const text = toOverlayText(line, scale, font, visible);
    if (!text) continue;
    if (visible) {
      const { x, y, width, height } = text.rect;
      items.push({ page: pageIndex, cover: { x: x - COVER_MARGIN, y: y - COVER_MARGIN, width: width + 2 * COVER_MARGIN, height: height + 2 * COVER_MARGIN, color: PAPER }, image: null });
    }
    items.push({ page: pageIndex, cover: null, image: null, text });
  }
  return items;
}
