import { OcrDirection } from '../../../ocr/enums/ocr-direction.enum';
import { OcrRegionKind } from '../../../ocr/enums/ocr-region-kind.enum';
import type { OcrChart } from '../../../ocr/models/ocr-chart.model';
import type { OcrLayout } from '../../../ocr/models/ocr-layout.model';
import type { OcrLine } from '../../../ocr/models/ocr-line.model';
import type { OcrTable } from '../../../ocr/models/ocr-table.model';
import type { Block } from '../../engine/model';
import { OCR_TABLE_WIDTH_TWIPS } from '../constants/ocr-blocks.constants';
import { ocrParagraphs } from './ocr-blocks.util';
import { ocrTableBlock } from './ocr-table-block.util';

const CELL = 100;

/** A plain grid for a chart's numbers: categories across, one row per series (named by its colour). */
function chartTable(chart: OcrChart): { table: OcrTable; text: Map<string, string> } {
  const rows = chart.series.length + 1;
  const cols = chart.categories.length + 1;
  const edges = (count: number) => Array.from({ length: count + 1 }, (_, i) => i * CELL);
  const cells = Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    return { row, col, rowSpan: 1, colSpan: 1, box: { x: col * CELL, y: row * CELL, width: CELL, height: CELL } };
  });
  const text = new Map<string, string>();
  chart.categories.forEach((name, index) => text.set(`0:${index + 1}`, name));
  chart.series.forEach((series, row) => {
    text.set(`${row + 1}:0`, series.name || `#${series.colour.toString(16).padStart(6, '0')}`);
    series.values.forEach((value, col) => text.set(`${row + 1}:${col + 1}`, String(value)));
  });
  return { table: { box: { x: 0, y: 0, width: cols * CELL, height: rows * CELL }, rowEdges: edges(rows), colEdges: edges(cols), cells, ruled: true }, text };
}

/**
 * Word blocks for a recognised page, in reading order: runs of text lines become paragraphs, a
 * recognised table becomes a real table (spans, widths, cell text), a chart becomes a table of its
 * numbers, and the text found inside a shape comes in as paragraphs. Pictures are not brought in.
 */
export function ocrLayoutBlocks(layout: OcrLayout): Block[] {
  const blocks: Block[] = [];
  const rightToLeft = layout.direction === OcrDirection.RightToLeft;
  let pending: OcrLine[] = [];
  const flush = () => {
    if (!pending.length) return;
    blocks.push(...ocrParagraphs([{ width: layout.width, height: layout.height, skewDegrees: 0, direction: layout.direction, lines: pending, elapsedMs: 0 }]));
    pending = [];
  };
  for (const region of layout.regions) {
    if (region.kind === OcrRegionKind.Text || region.kind === OcrRegionKind.Shape) {
      pending.push(...region.lines);
      continue;
    }
    flush();
    if (region.kind === OcrRegionKind.Table && region.table) {
      const text = region.cellText;
      blocks.push(ocrTableBlock(region.table, cell => text?.get(`${cell.row}:${cell.col}`) ?? '', rightToLeft, OCR_TABLE_WIDTH_TWIPS));
    } else if (region.kind === OcrRegionKind.Chart && region.chart && region.chart.series.length) {
      const { table, text } = chartTable(region.chart);
      blocks.push(ocrTableBlock(table, cell => text.get(`${cell.row}:${cell.col}`) ?? '', rightToLeft, OCR_TABLE_WIDTH_TWIPS));
    }
  }
  flush();
  return blocks;
}
