import { OcrDirection } from '../enums/ocr-direction.enum';
import { OcrRegionKind } from '../enums/ocr-region-kind.enum';
import type { OcrLayout } from '../models/ocr-layout.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrRegion } from '../models/ocr-region.model';
import type { OcrRegionChoice } from '../models/ocr-region-choice.model';

export const KEEP_REGION: OcrRegionChoice = { include: true, asText: false };

/** The text of a region as lines: its own lines, or one line per table cell, row by row. */
export function regionTextLines(region: OcrRegion): OcrLine[] {
  if (region.kind === OcrRegionKind.Table && region.table && region.cellText) {
    const text = region.cellText;
    return region.table.cells
      .map(cell => ({ cell, value: text.get(`${cell.row}:${cell.col}`) ?? '' }))
      .filter(entry => entry.value.length > 0)
      .map(({ cell, value }) => ({
        text: value,
        box: cell.box,
        confidence: 1,
        direction: OcrDirection.LeftToRight,
        words: [],
      }));
  }
  return region.lines.slice();
}

/**
 * Applies a person's choices to a layout: unticked regions are dropped, and a region marked "as
 * text" becomes plain text lines. A choice missing for a region means keep it as it is.
 */
export function applyRegionChoices(layout: OcrLayout, choices: readonly (OcrRegionChoice | undefined)[]): OcrLayout {
  const regions: OcrRegion[] = [];
  layout.regions.forEach((region, index) => {
    const choice = choices[index] ?? KEEP_REGION;
    if (!choice.include) return;
    if (!choice.asText || region.kind === OcrRegionKind.Text) {
      regions.push(region);
      return;
    }
    const lines = regionTextLines(region);
    if (lines.length) regions.push({ kind: OcrRegionKind.Text, box: region.box, lines });
  });
  return { ...layout, regions };
}

/** A short label for a region: its first words, or the size of its table. */
export function regionSummary(region: OcrRegion): string {
  if (region.kind === OcrRegionKind.Table && region.table) {
    return `${region.table.rowEdges.length - 1} × ${region.table.colEdges.length - 1}`;
  }
  if (region.kind === OcrRegionKind.Chart && region.chart) {
    return `${region.chart.categories.length} × ${region.chart.series.length}`;
  }
  const text = region.lines.map(line => line.text).join(' ');
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}
