import { Block, newId, newParagraph, Table, TableCell, TableRow, Wrap } from './model';
import type { ParseContext } from './parser.types';
import { TaskSlicer } from '../core/utils/schedule.util';
import { child, isW, kids } from './xml';

/** A block child of a cell, header or body: paragraphs, nested tables, raw markup. */
export type ParseBlockFn = (
  c: Element,
  container: Element,
  ctx: ParseContext,
  wrap: Wrap | null,
  out: Block[]
) => void;

/** A table of the body or a cell, parsed in one go. */
export function parseTable(
  tbl: Element,
  ctx: ParseContext,
  wrap: Wrap | null,
  parseBlock: ParseBlockFn
): Table {
  return tableOf(tbl, wrap, collectRows(tbl, ctx, parseBlock));
}

/** A long table of the body: each row can yield so opening a file does not freeze on one table. */
export async function parseTableSliced(
  tbl: Element,
  ctx: ParseContext,
  wrap: Wrap | null,
  parseBlock: ParseBlockFn,
  slicer: TaskSlicer
): Promise<Table> {
  const rows: TableRow[] = [];
  let pending: Element[] = [];
  for (const c of kids(tbl)) {
    if (isW(c, 'tblPr') || isW(c, 'tblGrid')) continue;
    if (isW(c, 'tr')) {
      if (slicer.due()) await slicer.next();
      rows.push(parseRow(c, pending, ctx, parseBlock));
      pending = [];
    } else pending.push(c);
  }
  if (pending.length && rows.length) rows[rows.length - 1].head.push(...pending);
  return tableOf(tbl, wrap, rows);
}

function collectRows(tbl: Element, ctx: ParseContext, parseBlock: ParseBlockFn): TableRow[] {
  const rows: TableRow[] = [];
  let pending: Element[] = [];
  for (const c of kids(tbl)) {
    if (isW(c, 'tblPr') || isW(c, 'tblGrid')) continue;
    if (isW(c, 'tr')) {
      rows.push(parseRow(c, pending, ctx, parseBlock));
      pending = [];
    } else pending.push(c);
  }
  if (pending.length && rows.length) rows[rows.length - 1].head.push(...pending);
  return rows;
}

function tableOf(tbl: Element, wrap: Wrap | null, rows: TableRow[]): Table {
  return {
    type: 'tbl',
    id: newId(),
    shell: tbl.cloneNode(false) as Element,
    tblPr: child(tbl, 'tblPr'),
    tblGrid: child(tbl, 'tblGrid'),
    rows,
    wrap,
  };
}

function parseRow(
  tr: Element,
  head: Element[],
  ctx: ParseContext,
  parseBlock: ParseBlockFn
): TableRow {
  const row: TableRow = {
    shell: tr.cloneNode(false) as Element,
    head: [...head],
    trPr: child(tr, 'trPr'),
    cells: [],
  };
  const addCell = (tc: Element) => row.cells.push(parseCell(tc, ctx, parseBlock));
  for (const c of kids(tr)) {
    if (isW(c, 'trPr')) continue;
    if (isW(c, 'tc')) addCell(c);
    else if (isW(c, 'sdt'))
      kids(child(c, 'sdtContent'))
        .filter(x => isW(x, 'tc'))
        .forEach(addCell);
    else row.head.push(c);
  }
  return row;
}

function parseCell(tc: Element, ctx: ParseContext, parseBlock: ParseBlockFn): TableCell {
  const blocks: Block[] = [];
  for (const c of kids(tc)) if (!isW(c, 'tcPr')) parseBlock(c, tc, ctx, null, blocks);
  if (blocks[blocks.length - 1]?.type !== 'p') blocks.push(newParagraph());
  return { shell: tc.cloneNode(false) as Element, tcPr: child(tc, 'tcPr'), blocks };
}
