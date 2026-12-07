import { paragraphText, Table, TableRow, walkParagraphs } from './model';
import { rowSlots } from './table-ops';
import { child } from './xml';

/** How the cells of the sort column are compared. */
export enum SortKind {
  Text = 'text',
  Number = 'number',
  Date = 'date',
}

export interface TableSortSpec {
  /** Grid column the rows are ordered by. */
  column: number;
  kind: SortKind;
  ascending: boolean;
  /** The first row holds headings and stays where it is. */
  header: boolean;
}

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

/** Western digits for Arabic-Indic and Persian ones, so both scripts sort alike. */
export function westernDigits(text: string): string {
  return text.replace(ARABIC_DIGITS, d => String(d.charCodeAt(0) & 0xf));
}

/** The text of the cell of `row` that starts at grid column `column`, or '' where there is none. */
export function sortCellText(row: TableRow, column: number): string {
  const slot = rowSlots(row).find(s => s.start <= column && column < s.start + s.span);
  if (!slot) return '';
  return [...walkParagraphs(slot.cell.blocks)].map(paragraphText).join(' ').trim();
}

/** A number in the cell's text: thousands separators and currency signs are ignored. */
export function sortNumber(text: string): number | null {
  const cleaned = westernDigits(text)
    .replace(/[٬,\s]/g, '')
    .replace(/٫/g, '.')
    .replace(/[^\d.+-]/g, '');
  if (!/\d/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** A date in the cell's text as milliseconds, reading day/month/year as well as ISO order. */
export function sortDate(text: string): number | null {
  const t = westernDigits(text).trim();
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const ms = dmy ? Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]) : Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}

/** Whether a row of the table can move on its own: no cell of it is part of a vertical merge. */
export function rowsAreIndependent(rows: TableRow[]): boolean {
  return rows.every(r => r.cells.every(c => !child(c.tcPr, 'vMerge')));
}

const collator = new Intl.Collator(['ar', 'en'], { numeric: true, sensitivity: 'base' });

/**
 * The order the texts take when sorted as text, numbers or dates: indexes into `texts`. Empty
 * texts and ones that are not a number or date go last whichever way the order runs; equal keys
 * keep their order.
 */
export function orderOf(texts: string[], kind: SortKind, ascending: boolean): number[] {
  const keyed = texts.map((text, index) => {
    const key = kind === SortKind.Number ? sortNumber(text) : kind === SortKind.Date ? sortDate(text) : text.trim() || null;
    return { index, key };
  });
  const sign = ascending ? 1 : -1;
  keyed.sort((x, y) => {
    if (x.key === null || y.key === null) {
      if (x.key === y.key) return x.index - y.index;
      return x.key === null ? 1 : -1;
    }
    const order = typeof x.key === 'number' && typeof y.key === 'number' ? x.key - y.key : collator.compare(String(x.key), String(y.key));
    return order * sign || x.index - y.index;
  });
  return keyed.map(k => k.index);
}

/**
 * Orders the rows of a table by one column, keeping the heading row first when asked. Returns
 * false, leaving the table alone, when rows are merged vertically or there is nothing to order.
 */
export function sortRows(t: Table, spec: TableSortSpec): boolean {
  const first = spec.header ? 1 : 0;
  const body = t.rows.slice(first);
  if (body.length < 2 || !rowsAreIndependent(t.rows)) return false;
  const order = orderOf(body.map(row => sortCellText(row, spec.column)), spec.kind, spec.ascending);
  t.rows.splice(first, body.length, ...order.map(i => body[i]));
  return true;
}
