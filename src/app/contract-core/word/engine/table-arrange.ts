import { newParagraph, Paragraph, paragraphText, Table, TableRow, walkParagraphs } from './model';
import { gridOf, rowSlots, setGrid, setRowHeight } from './table-ops';
import { attr, child, make, numAttr, onOff, withProp } from './xml';

/** Narrowest a column becomes when widths are worked out from the text, in twips. */
const MIN_COLUMN = 720;
/** Row height the rows share when none of them has a set height yet, in twips. */
const DEFAULT_ROW = 480;

/** Table alignment as Word writes it in w:jc of the table properties. */
export enum TableAlign {
  Start = 'left',
  Center = 'center',
  End = 'right',
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Every column the same width, the table keeping its total width. */
export function distributeColumns(t: Table) {
  const grid = gridOf(t);
  if (!grid.length) return;
  const each = sum(grid) / grid.length;
  setGrid(
    t,
    grid.map(() => each)
  );
}

/** Rows `from` to `to` all as tall as the tallest of them (at least a default) at its set height. */
export function distributeRows(t: Table, from = 0, to = t.rows.length - 1) {
  const rows = t.rows.slice(from, to + 1);
  const heights = rows.map(r => numAttr(child(r.trPr, 'trHeight'), 'val') ?? 0);
  const target = Math.max(DEFAULT_ROW, ...heights);
  for (const r of rows) setRowHeight(r, target);
}

const cellLength = (cell: { blocks: Parameters<typeof walkParagraphs>[0] }) =>
  Math.max(
    0,
    ...[...walkParagraphs(cell.blocks)].map(p => Math.max(...paragraphText(p).split(/\s+/).map(w => w.length), 0))
  );

/**
 * Column widths that follow the text: each column takes a share of the table's width in proportion
 * to its longest word, never narrower than a minimum, so short columns shrink and long ones grow.
 */
export function optimalColumns(t: Table) {
  const grid = gridOf(t);
  if (!grid.length) return;
  const weights = grid.map(() => 3);
  for (const row of t.rows)
    for (const s of rowSlots(row))
      if (s.span === 1) weights[s.start] = Math.max(weights[s.start], Math.min(cellLength(s.cell), 40));
  const total = sum(grid);
  const raw = weights.map(w => (w / sum(weights)) * total);
  const floor = Math.min(MIN_COLUMN, total / grid.length);
  const fixed = raw.map(w => Math.max(w, floor));
  const scale = total / sum(fixed);
  setGrid(
    t,
    fixed.map(w => w * scale)
  );
}

/** How the table's width is given: by its content, as a percentage of the text width, or as an exact size. */
export enum WidthMode {
  Auto = 'auto',
  Percent = 'pct',
  Absolute = 'dxa',
}

export interface TableWidth {
  mode: WidthMode;
  /** Percent (1 to 100) or twips; 0 for auto. */
  value: number;
}

export function tableWidth(t: Table): TableWidth {
  const w = child(t.tblPr, 'tblW');
  const type = attr(w, 'type');
  const n = numAttr(w, 'w') ?? 0;
  if (type === WidthMode.Percent) return { mode: WidthMode.Percent, value: Math.round(n / 50) };
  if (type === WidthMode.Absolute && n > 0) return { mode: WidthMode.Absolute, value: n };
  return { mode: WidthMode.Auto, value: 0 };
}

/** Sets the preferred width (w:tblW); a percentage is written in fiftieths of a percent. */
export function setTableWidth(t: Table, width: TableWidth) {
  const el =
    width.mode === WidthMode.Percent
      ? make('tblW', { w: String(Math.round(Math.min(100, Math.max(1, width.value)) * 50)), type: 'pct' })
      : width.mode === WidthMode.Absolute
        ? make('tblW', { w: String(Math.max(240, Math.round(width.value))), type: 'dxa' })
        : make('tblW', { w: '0', type: 'auto' });
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblW', el);
}

/** How a row's height is held: by its content, at least this tall, or exactly this tall. */
export enum HeightRule {
  Auto = 'auto',
  AtLeast = 'atLeast',
  Exact = 'exact',
}

export interface RowHeight {
  rule: HeightRule;
  twips: number;
}

export function rowHeightOf(row: TableRow): RowHeight {
  const h = child(row.trPr, 'trHeight');
  const twips = numAttr(h, 'val') ?? 0;
  if (!h || !twips) return { rule: HeightRule.Auto, twips: 0 };
  return { rule: attr(h, 'hRule') === 'exact' ? HeightRule.Exact : HeightRule.AtLeast, twips };
}

/** Sets the height rule and size of rows `from` to `to` (w:trHeight); auto removes it. */
export function setRowHeights(t: Table, from: number, to: number, height: RowHeight) {
  for (const row of t.rows.slice(from, to + 1))
    row.trPr = withProp(
      row.trPr,
      'trPr',
      'trHeight',
      height.rule === HeightRule.Auto ? null : make('trHeight', { val: String(Math.max(120, Math.round(height.twips))), hRule: height.rule })
    );
}

/** Aligns the table in the text area, or null for the default. */
export function setTableAlign(t: Table, align: TableAlign | null) {
  t.tblPr = withProp(t.tblPr, 'tblPr', 'jc', align && align !== TableAlign.Start ? make('jc', { val: align }) : null);
}

export function tableAlign(t: Table): TableAlign {
  const v = attr(child(t.tblPr, 'jc'), 'val');
  return v === 'center' ? TableAlign.Center : v === 'right' || v === 'end' ? TableAlign.End : TableAlign.Start;
}

/** Moves the table in from the margin by `twips` (w:tblInd). */
export function setTableIndent(t: Table, twips: number) {
  const v = Math.max(0, Math.round(twips));
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblInd', v ? make('tblInd', { w: String(v), type: 'dxa' }) : null);
}

export function tableIndent(t: Table): number {
  return numAttr(child(t.tblPr, 'tblInd'), 'w') ?? 0;
}

/** Lets rows `from` to `to` break across two pages, or keeps each on one page (w:cantSplit). */
export function setRowsBreak(t: Table, from: number, to: number, allow: boolean) {
  for (const row of t.rows.slice(from, to + 1))
    row.trPr = withProp(row.trPr, 'trPr', 'cantSplit', allow ? null : make('cantSplit'));
}

export function rowsMayBreak(row: TableRow): boolean {
  return onOff(child(row.trPr, 'cantSplit')) !== true;
}

/** Repeats rows `from` to `to` at the top of each page, or stops repeating them (w:tblHeader). */
export function setHeaderRows(t: Table, from: number, to: number, on: boolean) {
  for (const row of t.rows.slice(from, to + 1))
    row.trPr = withProp(row.trPr, 'trPr', 'tblHeader', on ? make('tblHeader') : null);
}

/** Rows that repeat as headings at the top, counted from the first row. */
export function headerRowCount(t: Table): number {
  let n = 0;
  while (n < t.rows.length && onOff(child(t.rows[n].trPr, 'tblHeader')) === true) n++;
  return n;
}

/**
 * Cuts the table before row `at` into two tables; returns the lower one (a copy of the properties
 * and grid with the later rows), or null when there is no row above or at to cut at. The caller
 * puts a paragraph between the two, since Word keeps tables apart by one.
 */
export function splitTableAt(t: Table, at: number, id: number): Table | null {
  if (at <= 0 || at >= t.rows.length) return null;
  const rows = t.rows.splice(at);
  return {
    type: 'tbl',
    id,
    shell: t.shell.cloneNode(false) as Element,
    tblPr: t.tblPr?.cloneNode(true) as Element | null,
    tblGrid: t.tblGrid?.cloneNode(true) as Element | null,
    rows,
    wrap: t.wrap,
  };
}

/**
 * Appends the rows of `next` to `t` when both have the same number of grid columns; false leaves
 * both alone. Rows keep their own cells and widths.
 */
export function mergeTables(t: Table, next: Table): boolean {
  if (gridOf(t).length !== gridOf(next).length) return false;
  t.rows.push(...next.rows);
  return true;
}

/** A paragraph to stand between two tables made from one. */
export const separator = (): Paragraph => newParagraph();
