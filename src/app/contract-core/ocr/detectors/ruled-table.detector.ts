import { DOTTED_RULE_GAP, EDGE_COVERAGE, MAX_RULE_LENGTH, MIN_CELL_SIDE, MIN_RULE_LENGTH, RULE_GLYPH_FACTOR, RULE_MERGE_GAP, RULE_SPAN_RATIO } from '../constants/ocr-table.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrTable } from '../models/ocr-table.model';
import type { OcrTableDetector } from '../models/ocr-table-detector.model';
import { buildCells } from '../utils/ocr-cell-grid.util';
import { inkMask } from '../utils/ocr-ink-mask.util';
import { medianGlyphHeight } from '../utils/ocr-glyph-size.util';
import { closeAlongColumns, closeAlongRows, horizontalRuns, unionMasks, verticalRuns } from '../utils/ocr-line-runs.util';
import { maskComponents } from '../utils/ocr-mask-components.util';
import { rulePositions } from '../utils/ocr-rule-positions.util';
import { cellFill } from '../utils/ocr-cell-fill.util';
import { semiRuledTables } from '../utils/ocr-semi-ruled.util';
import { ruleStyle } from '../utils/ocr-rule-style.util';

const BAND = 2;

function profile(mask: OcrInkMask, box: OcrBox, horizontal: boolean): Float32Array {
  const out = new Float32Array(horizontal ? box.height : box.width);
  for (let y = 0; y < box.height; y++) {
    const row = (box.y + y) * mask.width + box.x;
    for (let x = 0; x < box.width; x++) {
      if (mask.data[row + x]) out[horizontal ? y : x]++;
    }
  }
  return out;
}

/** Share of a straight stretch (a thin band around it) that carries rule pixels. */
function coverage(mask: OcrInkMask, horizontal: boolean, fixed: number, from: number, to: number): number {
  let hits = 0;
  let total = 0;
  for (let along = Math.round(from); along < Math.round(to); along++) {
    let on = false;
    for (let across = Math.round(fixed) - BAND; across <= Math.round(fixed) + BAND && !on; across++) {
      const x = horizontal ? along : across;
      const y = horizontal ? across : along;
      on = x >= 0 && y >= 0 && x < mask.width && y < mask.height && mask.data[y * mask.width + x] === 1;
    }
    hits += on ? 1 : 0;
    total++;
  }
  return total === 0 ? 0 : hits / total;
}

/**
 * Finds tables drawn with ruling lines: the rules are the ink in long horizontal and vertical
 * runs, a connected set of them is one table, the rule positions come from projection profiles,
 * and a missing rule between two cells merges them. Work is linear in the pixels of the page.
 */
export class RuledTableDetector implements OcrTableDetector {
  detect(image: OcrImage, lines: readonly OcrLine[] = []): OcrTable[] {
    const ink = this.withoutText(inkMask(image), lines);
    const glyph = medianGlyphHeight(lines);
    const minimum = glyph > 0 ? Math.min(MAX_RULE_LENGTH, Math.max(MIN_RULE_LENGTH, glyph * RULE_GLYPH_FACTOR)) : MIN_RULE_LENGTH;
    const horizontal = horizontalRuns(closeAlongRows(ink, DOTTED_RULE_GAP), minimum);
    const vertical = verticalRuns(closeAlongColumns(ink, DOTTED_RULE_GAP), minimum);
    const tables: OcrTable[] = [];
    for (const box of maskComponents(unionMasks(horizontal, vertical), minimum)) {
      const table = this.tableIn(box, horizontal, vertical, minimum, image, ink);
      if (table) tables.push(table);
    }
    tables.push(...semiRuledTables(horizontal, lines, glyph, minimum, tables.map(table => table.box)));
    return tables.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  }

  /** Clears the ink of recognised words, so underlines and bold strokes are not taken for rules. */
  private withoutText(mask: OcrInkMask, lines: readonly OcrLine[]): OcrInkMask {
    if (!lines.length) return mask;
    const data = mask.data.slice();
    for (const line of lines) {
      for (const word of line.words) {
        const x0 = Math.max(0, Math.floor(word.box.x) + 1);
        const x1 = Math.min(mask.width, Math.ceil(word.box.x + word.box.width) - 1);
        const y0 = Math.max(0, Math.floor(word.box.y) + 1);
        const y1 = Math.min(mask.height, Math.ceil(word.box.y + word.box.height) - 1);
        for (let y = y0; y < y1; y++) data.fill(0, y * mask.width + x0, y * mask.width + Math.max(x0, x1));
      }
    }
    return { width: mask.width, height: mask.height, data };
  }

  private tableIn(box: OcrBox, horizontal: OcrInkMask, vertical: OcrInkMask, minimum: number, image: OcrImage, ink: OcrInkMask): OcrTable | null {
    if (box.width < 2 * MIN_CELL_SIDE || box.height < 2 * MIN_CELL_SIDE) return null;
    const rowEdges = rulePositions(profile(horizontal, box, true), Math.max(minimum, box.width * RULE_SPAN_RATIO), RULE_MERGE_GAP).map(
      y => y + box.y
    );
    const colEdges = rulePositions(profile(vertical, box, false), Math.max(minimum, box.height * RULE_SPAN_RATIO), RULE_MERGE_GAP).map(
      x => x + box.x
    );
    if (rowEdges.length < 2 || colEdges.length < 2 || (rowEdges.length - 1) * (colEdges.length - 1) < 2) return null;
    const cells = buildCells(
      rowEdges,
      colEdges,
      (row, col) => coverage(vertical, false, colEdges[col], rowEdges[row], rowEdges[row + 1]) >= EDGE_COVERAGE,
      (row, col) => coverage(horizontal, true, rowEdges[row], colEdges[col], colEdges[col + 1]) >= EDGE_COVERAGE
    )
      .filter(cell => cell.box.width >= MIN_CELL_SIDE && cell.box.height >= MIN_CELL_SIDE)
      .map(cell => {
        const fill = cellFill(image, cell.box);
        return fill === null ? cell : { ...cell, fill };
      });
    if (cells.length < 2) return null;
    const style = ruleStyle(image, ink, rowEdges, colEdges);
    return {
      box: { x: colEdges[0], y: rowEdges[0], width: colEdges[colEdges.length - 1] - colEdges[0], height: rowEdges[rowEdges.length - 1] - rowEdges[0] },
      rowEdges,
      colEdges,
      cells,
      ruled: true,
      ...(style ? { rule: style } : {}),
    };
  }
}
