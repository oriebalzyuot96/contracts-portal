import type { Table } from './model';
import { rowSlots } from './table-ops';
import { attr, child } from './xml';

export interface TableLook {
  firstRow: boolean;
  lastRow: boolean;
  firstCol: boolean;
  lastCol: boolean;
  hBand: boolean;
  vBand: boolean;
}

export function readLook(tblPr: Element | null): TableLook {
  const el = child(tblPr, 'tblLook');
  const bits = parseInt(attr(el, 'val') ?? '0', 16) || 0;
  const flag = (name: string, mask: number) =>
    attr(el, name) !== null ? attr(el, name) === '1' : (bits & mask) !== 0;
  return {
    firstRow: flag('firstRow', 0x20),
    lastRow: flag('lastRow', 0x40),
    firstCol: flag('firstColumn', 0x80),
    lastCol: flag('lastColumn', 0x100),
    hBand: !flag('noHBand', 0x200),
    vBand: !flag('noVBand', 0x400),
  };
}

/** Which w:tblStylePr parts apply to a cell, lowest precedence first (17.7.6). */
export function conditions(
  l: TableLook,
  row: number,
  rows: number,
  col: number,
  span: number,
  cols: number
): string[] {
  const out: string[] = [];
  const first = l.firstRow && row === 0;
  const last = l.lastRow && row === rows - 1;
  const firstC = l.firstCol && col === 0;
  const lastC = l.lastCol && col + span >= cols;
  if (l.hBand && !first && !last)
    out.push((row - (l.firstRow ? 1 : 0)) % 2 === 0 ? 'band1Horz' : 'band2Horz');
  if (l.vBand && !firstC && !lastC)
    out.push((col - (l.firstCol ? 1 : 0)) % 2 === 0 ? 'band1Vert' : 'band2Vert');
  if (firstC) out.push('firstCol');
  if (lastC) out.push('lastCol');
  if (first) out.push('firstRow');
  if (last) out.push('lastRow');
  if (first && firstC) out.push('nwCell');
  if (first && lastC) out.push('neCell');
  if (last && firstC) out.push('swCell');
  if (last && lastC) out.push('seCell');
  return out;
}

export interface CellStyleContext {
  tableStyle: string | null;
  cond: string[];
}

/** The table style and conditional parts that style the text of one cell, as the layout reads them. */
export function cellStyleContext(t: Table, rowIndex: number, grid: number, span: number): CellStyleContext {
  const tableStyle = attr(child(t.tblPr, 'tblStyle'), 'val');
  if (!tableStyle) return { tableStyle: null, cond: [] };
  const columns = t.rows[0] ? rowSlots(t.rows[0]).reduce((n, s) => n + s.span, 0) : 0;
  return {
    tableStyle,
    cond: conditions(readLook(t.tblPr), rowIndex, t.rows.length, grid, span, columns),
  };
}
