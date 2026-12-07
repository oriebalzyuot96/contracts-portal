import {
  COLUMN_CLUSTER_FACTOR,
  MAX_ROW_DISTANCE_FACTOR,
  MIN_ROW_SCORE,
  MIN_TEXT_TABLE_COLUMNS,
  MIN_TEXT_TABLE_ROWS,
  PROSE_MAX_GAPS,
  PROSE_WORDS_PER_RUN,
  PROSE_WIDTH_SHARE,
} from '../constants/ocr-table.constants';
import type { OcrInterval } from '../models/ocr-interval.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrTable } from '../models/ocr-table.model';
import type { OcrTableDetector } from '../models/ocr-table-detector.model';
import { buildCells } from '../utils/ocr-cell-grid.util';
import { columnSeparators } from '../utils/ocr-column-separators.util';
import { gapIntervals, wordRuns } from '../utils/ocr-gap-intervals.util';
import { headerColumnGroups } from '../utils/ocr-header-span.util';
import { linesOutside, tableBetween } from '../utils/ocr-known-tables.util';
import { matchedRuns, rowsMatch } from '../utils/ocr-row-match.util';

/**
 * Finds tables without rules by matching rows: two neighbouring lines match when the word gaps of
 * the one with fewer gaps all line up with gaps of the other. Runs of at least three matching rows
 * are candidates; a candidate is kept when its columns are present in most rows and none of its
 * lines looks like a paragraph. A first row whose cells each span two or more columns becomes a
 * header. Sorting dominates: O(n log n) in the lines and words.
 */
export class TextTableDetector implements OcrTableDetector {
  detect(_image: unknown, lines: readonly OcrLine[], known: readonly OcrTable[] = []): OcrTable[] {
    const candidates = linesOutside(lines, known).filter(line => line.words.length > 1);
    const ordered = candidates.sort((a, b) => a.box.y - b.box.y);
    if (ordered.length < MIN_TEXT_TABLE_ROWS) return [];
    const gaps = ordered.map(gapIntervals);
    const matchesNext = ordered.slice(1).map((line, i) => this.neighbours(ordered[i], line, known) && rowsMatch(gaps[i], gaps[i + 1]));
    const pageLeft = Math.min(...ordered.map(line => line.box.x));
    const pageWidth = Math.max(...ordered.map(line => line.box.x + line.box.width)) - pageLeft;
    const tables: OcrTable[] = [];
    for (const run of matchedRuns(matchesNext, MIN_ROW_SCORE)) {
      if (run.length < MIN_TEXT_TABLE_ROWS) continue;
      const table = this.tableOf(
        run.map(i => ordered[i]),
        run.map(i => gaps[i]),
        pageWidth
      );
      if (table) tables.push(table);
    }
    return tables;
  }

  private neighbours(upper: OcrLine, lower: OcrLine, known: readonly OcrTable[]): boolean {
    const distance = lower.box.y - (upper.box.y + upper.box.height);
    return distance <= MAX_ROW_DISTANCE_FACTOR * upper.box.height && !tableBetween(upper.box, lower.box, known);
  }

  private looksLikeProse(line: OcrLine, gapCount: number, pageWidth: number): boolean {
    return (
      pageWidth > 0 &&
      line.box.width >= PROSE_WIDTH_SHARE * pageWidth && gapCount <= PROSE_MAX_GAPS && line.words.length >= PROSE_WORDS_PER_RUN * (gapCount + 1)
    );
  }

  private tableOf(block: readonly OcrLine[], rowGaps: readonly (readonly OcrInterval[])[], pageWidth: number): OcrTable | null {
    if (block.some((line, i) => this.looksLikeProse(line, rowGaps[i].length, pageWidth))) return null;
    const tolerance = COLUMN_CLUSTER_FACTOR * block[0].box.height;
    const headed = this.withHeader(block, rowGaps, tolerance);
    const separators = headed?.separators ?? columnSeparators(rowGaps, tolerance);
    if (!separators || separators.length + 1 < MIN_TEXT_TABLE_COLUMNS) return null;
    const left = Math.min(...block.map(line => line.box.x));
    const right = Math.max(...block.map(line => line.box.x + line.box.width));
    const colEdges = [left, ...separators, right];
    const rowEdges = [block[0].box.y, ...block.slice(1).map((line, i) => (line.box.y + block[i].box.y + block[i].box.height) / 2)];
    rowEdges.push(block[block.length - 1].box.y + block[block.length - 1].box.height);
    const groups = headed?.groups;
    const cells = buildCells(
      rowEdges,
      colEdges,
      (row, col) => !(row === 0 && groups && groups[col] === groups[col - 1]),
      () => true
    );
    return {
      box: { x: left, y: rowEdges[0], width: right - left, height: rowEdges[rowEdges.length - 1] - rowEdges[0] },
      rowEdges,
      colEdges,
      cells,
      ruled: false,
      ...(groups ? { headerRows: 1 } : {}),
    };
  }

  /** Separators from the body rows plus the header's column groups, when the first row spans body columns. */
  private withHeader(
    block: readonly OcrLine[],
    rowGaps: readonly (readonly OcrInterval[])[],
    tolerance: number
  ): { separators: number[]; groups: number[] } | null {
    if (block.length < MIN_TEXT_TABLE_ROWS) return null;
    const separators = columnSeparators(rowGaps.slice(1), tolerance);
    if (!separators) return null;
    const left = Math.min(...block.map(line => line.box.x));
    const right = Math.max(...block.map(line => line.box.x + line.box.width));
    const groups = headerColumnGroups(wordRuns(block[0]), [left, ...separators, right]);
    return groups ? { separators, groups } : null;
  }
}
