/**
 * Copying a block of cells and pasting cells over cells, as Word's Overwrite Cells does: the copied
 * contents land cell by cell from a starting cell, rows are added below when the block runs past the
 * last row, and columns past the table's edge are left out. The target cells keep their own
 * properties (width, borders, shading); only their contents change.
 */
import { Table, TableCell } from './model';
import { freshTableCopy } from './table-clipboard';
import { CellSlot, gridOf, insertRow, rowSlots, setGrid } from './table-ops';
import { attr, child, withProp } from './xml';

const continues = (cell: TableCell) => {
  const vm = child(cell.tcPr, 'vMerge');
  return !!vm && attr(vm, 'val') !== 'restart';
};

/** The cells that start a merge or stand alone, from the one covering grid column `grid` on. */
function slotsFrom(cells: CellSlot[], grid: number): CellSlot[] {
  const first = cells.findIndex(s => s.start + s.span > grid);
  return first < 0 ? [] : cells.slice(first).filter(s => !continues(s.cell));
}

/**
 * A table holding only the cells of rows `rows` that start within grid columns `cols`, inclusive,
 * as a copy that shares nothing with `t`. Null when no cell falls inside.
 */
export function cellBlock(t: Table, rows: [number, number], cols: [number, number]): Table | null {
  const copy = freshTableCopy(t);
  const grid = gridOf(t);
  copy.rows = copy.rows.slice(rows[0], rows[1] + 1);
  let from = Infinity;
  let to = -1;
  for (const row of copy.rows) {
    const kept = rowSlots(row).filter(s => s.start >= cols[0] && s.start <= cols[1]);
    for (const s of kept) {
      from = Math.min(from, s.start);
      to = Math.max(to, s.start + s.span);
    }
    row.cells = kept.map(s => s.cell);
    row.trPr = withProp(withProp(row.trPr, 'trPr', 'gridBefore', null), 'trPr', 'gridAfter', null);
    for (const cell of row.cells)
      if (continues(cell) && row === copy.rows[0]) cell.tcPr = withProp(cell.tcPr, 'tcPr', 'vMerge', null);
  }
  copy.rows = copy.rows.filter(r => r.cells.length);
  if (!copy.rows.length || to < 0) return null;
  setGrid(copy, grid.slice(from, to));
  return copy;
}

/**
 * Pastes the cells of `source` over `target` from row `rowIndex` and grid column `grid`, adding rows
 * at the bottom as needed. `source` must not be used afterwards: its cell contents move into `target`.
 * Returns the cells that received contents, the first one first.
 */
export function pasteCells(target: Table, rowIndex: number, grid: number, source: Table): TableCell[] {
  const filled: TableCell[] = [];
  source.rows.forEach((row, r) => {
    const at = rowIndex + r;
    while (at >= target.rows.length) insertRow(target, target.rows.length - 1, true);
    const into = slotsFrom(rowSlots(target.rows[at]), grid);
    const from = rowSlots(row).filter(s => !continues(s.cell));
    from.forEach((s, i) => {
      const cell = into[i]?.cell;
      if (!cell || !s.cell.blocks.length) return;
      cell.blocks = s.cell.blocks;
      filled.push(cell);
    });
  });
  return filled;
}
