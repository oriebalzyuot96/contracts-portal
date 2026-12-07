import {
  Block,
  newId,
  newParagraph,
  Paragraph,
  paragraphLength,
  Table,
  TableCell,
  TableRow,
  walkParagraphs,
} from './model';
import { attr, child, childrenNamed, make, numAttr, onOff, withProp } from './xml';
import { BorderLine, BorderScope } from './table-ops.enum';

export { BorderLine, BorderScope };

export interface CellSlot {
  cell: TableCell;
  start: number;
  span: number;
}

export function rowSlots(row: TableRow): CellSlot[] {
  let g = numAttr(child(row.trPr, 'gridBefore'), 'val') ?? 0;
  return row.cells.map(cell => {
    const span = numAttr(child(cell.tcPr, 'gridSpan'), 'val') ?? 1;
    const slot = { cell, start: g, span };
    g += span;
    return slot;
  });
}

function slotAt(row: TableRow, g: number): CellSlot | undefined {
  return rowSlots(row).find(s => s.start <= g && g < s.start + s.span);
}

export function gridOf(t: Table): number[] {
  const grid = childrenNamed(t.tblGrid, 'gridCol').map(g => numAttr(g, 'w') ?? 0);
  const count = t.rows.reduce(
    (most, r) => Math.max(most, rowSlots(r).reduce((n, s) => Math.max(n, s.start + s.span), 0)),
    0
  );
  if (grid.length >= count && grid.some(Boolean)) return grid;
  return Array.from({ length: count }, () => 9000 / Math.max(count, 1));
}

/** Writes grid widths and every cell's w:tcW; a dxa table width follows the grid total. */
export function setGrid(t: Table, grid: number[]) {
  setGridColumns(t, grid);
  setCellWidths(t, grid);
}

/** The grid columns and a dxa table width that follows their total; the cells keep their own widths. */
export function setGridColumns(t: Table, grid: number[]) {
  const el = make('tblGrid');
  for (const w of grid) el.appendChild(make('gridCol', { w: String(Math.round(w)) }));
  t.tblGrid = el;
  const tblW = child(t.tblPr, 'tblW');
  if (!tblW || attr(tblW, 'type') === 'dxa' || attr(tblW, 'type') === 'auto') {
    const total = String(Math.round(grid.reduce((a, b) => a + b, 0)));
    t.tblPr = withProp(t.tblPr, 'tblPr', 'tblW', make('tblW', { w: total, type: 'dxa' }));
  }
}

/** Writes every cell's w:tcW from the grid, leaving the cells that already have that width. */
export function setCellWidths(t: Table, grid: number[]) {
  for (const r of t.rows) {
    for (const s of rowSlots(r)) {
      const w = String(Math.round(grid.slice(s.start, s.start + s.span).reduce((a, b) => a + b, 0)));
      const old = child(s.cell.tcPr, 'tcW');
      if (old && attr(old, 'w') === w && attr(old, 'type') === 'dxa') continue;
      s.cell.tcPr = withProp(s.cell.tcPr, 'tcPr', 'tcW', make('tcW', { w, type: 'dxa' }));
    }
  }
}

function setSpan(cell: TableCell, span: number) {
  cell.tcPr = withProp(
    cell.tcPr,
    'tcPr',
    'gridSpan',
    span > 1 ? make('gridSpan', { val: String(span) }) : null
  );
}

function setVMerge(cell: TableCell, value: 'restart' | 'continue' | null) {
  const el =
    value === 'restart' ? make('vMerge', { val: 'restart' }) : value ? make('vMerge') : null;
  cell.tcPr = withProp(cell.tcPr, 'tcPr', 'vMerge', el);
}

function vMergeOf(cell: TableCell | undefined): 'restart' | 'continue' | null {
  const vm = child(cell?.tcPr, 'vMerge');
  return vm ? (attr(vm, 'val') === 'restart' ? 'restart' : 'continue') : null;
}

/** An empty paragraph that keeps the formatting of the first paragraph of a source cell. */
function emptyLike(source: TableCell | null): Paragraph {
  const first = source?.blocks.find(b => b.type === 'p') as Paragraph | undefined;
  return newParagraph(withProp(first?.pPr ?? null, 'pPr', 'sectPr', null));
}

function blankCell(source: TableCell): TableCell {
  return {
    shell: source.shell.cloneNode(false) as Element,
    tcPr: source.tcPr,
    blocks: [emptyLike(source)],
  };
}

export function insertRow(t: Table, index: number, after: boolean): number {
  const model = t.rows[index];
  const at = after ? index + 1 : index;
  const row: TableRow = {
    shell: model.shell.cloneNode(false) as Element,
    head: [],
    trPr: withProp(model.trPr, 'trPr', 'tblHeader', null),
    cells: model.cells.map(blankCell),
  };
  const next = t.rows[at];
  for (const s of rowSlots(row)) {
    const continues = vMergeOf(next ? slotAt(next, s.start)?.cell : undefined) === 'continue';
    setVMerge(s.cell, continues ? 'continue' : null);
  }
  t.rows.splice(at, 0, row);
  return at;
}

/** Returns false when the table has no rows left and must be removed. */
export function deleteRow(t: Table, index: number): boolean {
  const row = t.rows[index];
  const next = t.rows[index + 1];
  for (const s of rowSlots(row)) {
    const below = next ? slotAt(next, s.start)?.cell : undefined;
    if (vMergeOf(s.cell) === 'restart' && below && vMergeOf(below) === 'continue') {
      setVMerge(
        below,
        vMergeOf(t.rows[index + 2] ? slotAt(t.rows[index + 2], s.start)?.cell : undefined) ===
          'continue'
          ? 'restart'
          : null
      );
      below.blocks = s.cell.blocks;
    }
  }
  t.rows.splice(index, 1);
  return t.rows.length > 0;
}

export function insertColumn(t: Table, g: number, after: boolean) {
  const grid = gridOf(t);
  const total = grid.reduce((a, b) => a + b, 0);
  const at = after ? g + 1 : g;
  for (const row of t.rows) {
    const slots = rowSlots(row);
    const inside = slots.find(s => s.start < at && at < s.start + s.span);
    if (inside) {
      setSpan(inside.cell, inside.span + 1);
      continue;
    }
    const index = slots.findIndex(s => s.start >= at);
    const model = (slots[index] ?? slots[slots.length - 1]).cell;
    const cell = blankCell(model);
    setSpan(cell, 1);
    row.cells.splice(index < 0 ? row.cells.length : index, 0, cell);
  }
  grid.splice(at, 0, grid[g]);
  const scale = total / grid.reduce((a, b) => a + b, 0);
  setGrid(
    t,
    grid.map(w => w * scale)
  );
}

/** Returns false when no column is left. */
export function deleteColumn(t: Table, g: number): boolean {
  const grid = gridOf(t);
  grid.splice(g, 1);
  if (!grid.length) return false;
  for (const row of t.rows) {
    const s = slotAt(row, g);
    if (!s) continue;
    if (s.span > 1) setSpan(s.cell, s.span - 1);
    else row.cells.splice(row.cells.indexOf(s.cell), 1);
  }
  t.rows = t.rows.filter(r => r.cells.length);
  if (!t.rows.length) return false;
  setGrid(t, grid);
  return true;
}

function hasText(b: Block[]) {
  for (const p of walkParagraphs(b)) if (paragraphLength(p) > 0) return true;
  return b.some(x => x.type === 'tbl');
}

function moveContent(from: TableCell, to: TableCell) {
  if (!hasText(from.blocks)) return;
  to.blocks = hasText(to.blocks) ? [...to.blocks, ...from.blocks] : from.blocks;
  from.blocks = [emptyLike(from)];
}

/** Merges the rectangle spanned by two grid corners, growing it to whole cells first. */
export function mergeCells(
  t: Table,
  r1: number,
  g1: number,
  r2: number,
  g2: number
): TableCell | null {
  let top = Math.min(r1, r2);
  const bottom = Math.max(r1, r2);
  let left = Math.min(g1, g2);
  let right = Math.max(g1, g2);
  for (let changed = true; changed; ) {
    changed = false;
    for (let r = top; r <= bottom; r++) {
      for (const s of rowSlots(t.rows[r])) {
        const end = s.start + s.span - 1;
        if (s.start > right || end < left) continue;
        if (s.start < left) ((left = s.start), (changed = true));
        if (end > right) ((right = end), (changed = true));
      }
    }
  }
  while (
    top > 0 &&
    rowSlots(t.rows[top]).some(
      s => s.start >= left && s.start <= right && vMergeOf(s.cell) === 'continue'
    )
  )
    top--;
  const span = right - left + 1;
  let target: TableCell | null = null;
  for (let r = top; r <= bottom; r++) {
    const row = t.rows[r];
    const inside = rowSlots(row).filter(s => s.start >= left && s.start <= right);
    const keep = inside[0];
    if (!keep) continue;
    for (const s of inside.slice(1)) {
      moveContent(s.cell, keep.cell);
      row.cells.splice(row.cells.indexOf(s.cell), 1);
    }
    setSpan(keep.cell, span);
    if (!target) target = keep.cell;
    else moveContent(keep.cell, target);
    if (bottom > top) setVMerge(keep.cell, keep.cell === target ? 'restart' : 'continue');
    else setVMerge(keep.cell, null);
  }
  setGrid(t, gridOf(t));
  return target;
}

/** Undoes horizontal and vertical merging of the cell at a grid position. */
export function unmergeCell(t: Table, rowIndex: number, g: number) {
  let top = rowIndex;
  while (top > 0 && vMergeOf(slotAt(t.rows[top], g)?.cell) === 'continue') top--;
  const start = slotAt(t.rows[top], g);
  if (!start) return;
  const first = start.start;
  const span = start.span;
  for (let r = top; r < t.rows.length; r++) {
    const s = slotAt(t.rows[r], first);
    if (!s) break;
    if (r > top && vMergeOf(s.cell) !== 'continue') break;
    setVMerge(s.cell, null);
    if (span > 1) {
      setSpan(s.cell, 1);
      const extra = Array.from({ length: span - 1 }, () => blankCell(s.cell));
      t.rows[r].cells.splice(t.rows[r].cells.indexOf(s.cell) + 1, 0, ...extra);
    }
  }
  setGrid(t, gridOf(t));
}

/** Splits one cell into two columns; the other rows span the new grid line. */
export function splitCell(t: Table, rowIndex: number, g: number) {
  const grid = gridOf(t);
  const own = slotAt(t.rows[rowIndex], g)!;
  const line = own.start + own.span - 1;
  const half = grid[line] / 2;
  grid.splice(line, 1, half, half);
  for (const row of t.rows) {
    const s = slotAt(row, line);
    if (!s) continue;
    if (row === t.rows[rowIndex]) {
      row.cells.splice(row.cells.indexOf(s.cell) + 1, 0, {
        ...blankCell(s.cell),
        tcPr: withProp(s.cell.tcPr, 'tcPr', 'gridSpan', null),
      });
    } else setSpan(s.cell, s.span + 1);
  }
  setGrid(t, grid);
}

/**
 * Moves the border after grid column `g`; the last border changes the table width. With `alone`
 * only that column changes, and the table grows or shrinks by the same amount (Shift while dragging).
 */
export function resizeColumn(t: Table, base: number[], g: number, delta: number, cells = true, alone = false) {
  const grid = [...base];
  const MIN = 240;
  let d = Math.max(delta, MIN - grid[g]);
  if (!alone && g + 1 < grid.length) {
    d = Math.min(d, grid[g + 1] - MIN);
    grid[g + 1] -= d;
  }
  grid[g] += d;
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblLayout', make('tblLayout', { type: 'fixed' }));
  if (cells) setGrid(t, grid);
  else setGridColumns(t, grid);
}

export function setRowHeight(row: TableRow, twips: number) {
  const rule = attr(child(row.trPr, 'trHeight'), 'hRule');
  const el = make('trHeight', {
    val: String(Math.max(120, Math.round(twips))),
    hRule: rule === 'exact' ? 'exact' : 'atLeast',
  });
  row.trPr = withProp(row.trPr, 'trPr', 'trHeight', el);
}

export function setTableBidi(t: Table, on: boolean) {
  t.tblPr = withProp(t.tblPr, 'tblPr', 'bidiVisual', on ? make('bidiVisual') : null);
}

export function isTableBidi(t: Table) {
  return onOff(child(t.tblPr, 'bidiVisual')) === true;
}

export function toggleHeaderRow(t: Table, index: number) {
  const row = t.rows[index];
  const on = onOff(child(row.trPr, 'tblHeader')) === true;
  row.trPr = withProp(row.trPr, 'trPr', 'tblHeader', on ? null : make('tblHeader'));
}

export function setCellShade(cell: TableCell, fill: string | null) {
  const el = fill ? make('shd', { val: 'clear', color: 'auto', fill }) : null;
  cell.tcPr = withProp(cell.tcPr, 'tcPr', 'shd', el);
}

export function setTableBorders(t: Table, on: boolean) {
  const el = make('tblBorders');
  for (const side of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']) {
    el.appendChild(
      on
        ? make(side, { val: 'single', sz: '4', space: '0', color: 'auto' })
        : make(side, { val: 'nil' })
    );
  }
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblBorders', el);
}

export function newTable(rows: number, cols: number, width: number, bidi: boolean): Table {
  const w = Math.floor(width / cols);
  const table: Table = {
    type: 'tbl',
    id: newId(),
    shell: make('tbl'),
    tblPr: make('tblPr'),
    tblGrid: null,
    rows: [],
    wrap: null,
  };
  if (bidi) setTableBidi(table, true);
  setTableBorders(table, true);
  const pPr = bidi ? withProp(null, 'pPr', 'bidi', make('bidi')) : null;
  for (let r = 0; r < rows; r++) {
    table.rows.push({
      shell: make('tr'),
      head: [],
      trPr: null,
      cells: Array.from({ length: cols }, () => ({
        shell: make('tc'),
        tcPr: null,
        blocks: [newParagraph(pPr)],
      })),
    });
  }
  setGrid(
    table,
    Array.from({ length: cols }, () => w)
  );
  return table;
}

export interface TableBorderSpec {
  scope: BorderScope;
  line: BorderLine;
  /** Eighths of a point, as w:sz. */
  size: number;
  /** Hex colour without #, or "auto". */
  color: string;
}

const OUTSIDE = ['top', 'left', 'bottom', 'right'];
const INSIDE = ['insideH', 'insideV'];

/** Writes the table's borders (w:tblBorders): every line, the outside frame only, or none. */
export function setTableBorderSpec(t: Table, spec: TableBorderSpec) {
  const el = make('tblBorders');
  for (const side of [...OUTSIDE, ...INSIDE]) {
    const shown =
      spec.scope === BorderScope.All ||
      (spec.scope === BorderScope.Outside && OUTSIDE.includes(side));
    el.appendChild(
      shown
        ? make(side, { val: spec.line, sz: String(spec.size), space: '0', color: spec.color })
        : make(side, { val: 'nil' })
    );
  }
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblBorders', el);
}

/** The table's own borders as the dialog shows them; a table without them reads as single black lines. */
export function tableBorderSpec(t: Table): TableBorderSpec {
  const el = child(t.tblPr, 'tblBorders');
  const shown = (side: string) => {
    const v = attr(child(el, side), 'val');
    return !!v && v !== 'nil' && v !== 'none';
  };
  const top = child(el, 'top');
  const line = attr(top, 'val');
  const scope: BorderScope = !el
    ? BorderScope.All
    : !OUTSIDE.some(shown)
      ? BorderScope.None
      : INSIDE.some(shown)
        ? BorderScope.All
        : BorderScope.Outside;
  return {
    scope,
    line:
      line === BorderLine.Double || line === BorderLine.Dashed || line === BorderLine.Dotted
        ? line
        : BorderLine.Single,
    size: numAttr(top, 'sz') ?? 4,
    color: attr(top, 'color') ?? 'auto',
  };
}

/** Sets the direction the cell's text runs in (w:textDirection): across, down (tbRl) or up (btLr). */
export function setCellDirection(cell: TableCell, dir: 'lrTb' | 'tbRl' | 'btLr') {
  cell.tcPr = withProp(
    cell.tcPr,
    'tcPr',
    'textDirection',
    dir === 'lrTb' ? null : make('textDirection', { val: dir })
  );
}

/** Lines the cell's text up with its top, middle or bottom (w:vAlign). */
export function setCellVAlign(cell: TableCell, v: 'top' | 'center' | 'bottom') {
  cell.tcPr = withProp(
    cell.tcPr,
    'tcPr',
    'vAlign',
    v === 'top' ? null : make('vAlign', { val: v })
  );
}
