import { SEMI_RULE_GAP_GLYPHS, SEMI_RULE_MIN_RULES, SEMI_RULE_OVERLAP } from '../constants/ocr-table.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrTable } from '../models/ocr-table.model';
import { insideShare } from './ocr-box.util';
import { buildCells } from './ocr-cell-grid.util';
import { columnSeparators } from './ocr-column-separators.util';
import { gapIntervals } from './ocr-gap-intervals.util';
import { maskComponents } from './ocr-mask-components.util';

const overlap = (a: OcrBox, b: OcrBox): number => {
  const shared = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  return shared <= 0 ? 0 : shared / Math.min(a.width, b.width);
};

/** Rules one under another, about as wide as each other and close enough to enclose rows of text. */
function stacks(rules: readonly OcrBox[], reach: number): OcrBox[][] {
  const groups: OcrBox[][] = [];
  for (const rule of rules.slice().sort((a, b) => a.y - b.y)) {
    const group = groups.find(items => {
      const last = items[items.length - 1];
      return overlap(last, rule) >= SEMI_RULE_OVERLAP && rule.y - (last.y + last.height) <= reach;
    });
    if (group) group.push(rule);
    else groups.push([rule]);
  }
  return groups;
}

/**
 * Finds tables that have horizontal rules only (typical statements and invoices): rules stacked
 * above each other bound the rows, and the columns come from the empty stretches that line up
 * through the words of all rows. A stack inside a table found already, with too few rules or
 * without a clear column gap, is not a table. The cost is the rule components plus the words.
 */
export function semiRuledTables(
  horizontal: OcrInkMask,
  lines: readonly OcrLine[],
  glyph: number,
  minimum: number,
  taken: readonly OcrBox[]
): OcrTable[] {
  const reach = Math.max(minimum, glyph * SEMI_RULE_GAP_GLYPHS);
  // maskComponents asks for the minimum on both sides, and a rule is a few pixels thick: only its length is checked.
  const rules = maskComponents(horizontal)
    .filter(rule => rule.width >= minimum)
    .filter(rule => !taken.some(box => insideShare(rule, box) > 0.5));
  const tables: OcrTable[] = [];
  for (const group of stacks(rules, reach)) {
    if (group.length < SEMI_RULE_MIN_RULES) continue;
    const left = Math.min(...group.map(rule => rule.x));
    const right = Math.max(...group.map(rule => rule.x + rule.width));
    const rowEdges = group.map(rule => rule.y + rule.height / 2);
    const rowGaps = rowEdges.slice(1).map((bottom, index) => {
      const row = lines.filter(line => line.box.y >= rowEdges[index] - 1 && line.box.y + line.box.height <= bottom + 1 && line.box.x >= left - 2 && line.box.x + line.box.width <= right + 2);
      return row.flatMap(gapIntervals);
    });
    const separators = columnSeparators(rowGaps, glyph);
    if (!separators) continue;
    const colEdges = [left, ...separators, right];
    const cells = buildCells(
      rowEdges,
      colEdges,
      () => true,
      () => true
    );
    tables.push({
      box: { x: left, y: rowEdges[0], width: right - left, height: rowEdges[rowEdges.length - 1] - rowEdges[0] },
      rowEdges,
      colEdges,
      cells,
      ruled: true,
    });
  }
  return tables;
}
