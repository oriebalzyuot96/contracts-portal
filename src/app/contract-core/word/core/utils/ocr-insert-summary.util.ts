import { OcrRegionKind } from '../../../ocr/enums/ocr-region-kind.enum';
import type { OcrRegion } from '../../../ocr/models/ocr-region.model';
import type { TranslationKey } from '../i18n/translation-key';

/** What the person is told after parts of a picture were put into the document. */
export interface OcrInsertMessage {
  readonly key: TranslationKey;
  readonly params: Record<string, number>;
}

/**
 * The message for an insertion: text lines are counted only for text, a lone table says its size,
 * and text with tables says both. `blocks` is the number of blocks that went in, used when the
 * parts carried neither text lines nor a table (a chart or a shape). O(regions).
 */
export function ocrInsertMessage(regions: readonly OcrRegion[], blocks: number): OcrInsertMessage {
  const lines = regions.filter(region => region.kind === OcrRegionKind.Text).reduce((sum, region) => sum + region.lines.length, 0);
  const tables = regions.filter(region => region.kind === OcrRegionKind.Table && region.table);
  if (!tables.length) return { key: 'WORD_EDITOR_OCR_DONE', params: { lines: lines || blocks } };
  if (!lines && tables.length === 1) {
    const table = tables[0].table;
    return { key: 'WORD_EDITOR_OCR_DONE_TABLE', params: { rows: (table?.rowEdges.length ?? 1) - 1, cols: (table?.colEdges.length ?? 1) - 1 } };
  }
  return { key: 'WORD_EDITOR_OCR_DONE_MIXED', params: { lines, tables: tables.length } };
}
