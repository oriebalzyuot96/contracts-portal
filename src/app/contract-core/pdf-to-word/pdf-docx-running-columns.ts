import type { DocxSourceLine } from './pdf-docx.types';
import type { GridBlock } from './models/layout-block.model';

const MIN_COLUMN_LINES = 2;
const FULL_LINE = 0.7;
/** A long run of wrapped lines fills less of a narrow column than a full-width English line. */
const WRAPPED_LINE = 0.28;
const LONG_COLUMN = 4;

/**
 * Side-by-side columns of wrapped running text, which Word should flow as section columns; short
 * pieces side by side (parties, signature and date labels) stay a table. In every column at least
 * half the text sits on lines that run most of the way across it.
 */
export function isRunningText(grid: GridBlock): boolean {
  if (grid.layout !== 'columns') return false;
  const cells = grid.rows[0] ?? [];
  const long = cells.length >= 2 && cells.every(column => column.length >= LONG_COLUMN);
  const paired =
    cells.length >= 2 &&
    cells.every(column => column.length >= 2) &&
    cells[0].length === cells[1].length &&
    cells[0].every((line, i) => Math.abs(line.y - cells[1][i].y) < Math.min(line.size, cells[1][i].size) * 0.45);
  const linesOf = (c: number) => (cells[c] ?? []).filter(line => line.text.trim());
  const wideLines = (c: number, fill: number) => {
    const span = grid.columns[c].right - grid.columns[c].left;
    return linesOf(c).filter(line => line.width >= span * fill);
  };
  if (paired && !long && !grid.columns.every((_, c) => wideLines(c, WRAPPED_LINE).length >= 1)) return false;
  const fill = long || paired ? WRAPPED_LINE : FULL_LINE;
  return grid.columns.every((_, c) => {
    const lines = linesOf(c);
    const chars = (list: readonly DocxSourceLine[]) => list.reduce((sum, line) => sum + line.text.trim().length, 0);
    const wide = wideLines(c, fill);
    return wide.length >= Math.min(MIN_COLUMN_LINES, lines.length) && chars(wide) * 2 >= chars(lines);
  });
}
