import { Block, walkParagraphs, walkTables } from '../model';
import { attr, child, make, withProp } from '../xml';
import type { FixedRow, TouchParagraph } from './improve.types';

/** Table rows whose height is fixed (w:trHeight w:hRule="exact"), which cuts off text that does not fit. */
export function findFixedRows(blocks: Block[]): FixedRow[] {
  const out: FixedRow[] = [];
  for (const table of walkTables(blocks))
    for (const row of table.rows) if (attr(child(row.trPr, 'trHeight'), 'hRule') === 'exact') out.push({ table, row });
  return out;
}

/** Makes the rows at least as tall as they were, so they grow with their text. Returns how many changed. */
export function relaxFixedRows(found: readonly FixedRow[], touch: TouchParagraph): number {
  for (const { row } of found) {
    const val = attr(child(row.trPr, 'trHeight'), 'val');
    row.trPr = withProp(row.trPr, 'trPr', 'trHeight', make('trHeight', val === null ? { hRule: 'atLeast' } : { val, hRule: 'atLeast' }));
  }
  // Table layouts are cached by their paragraphs' revisions.
  for (const table of new Set(found.map(f => f.table))) for (const p of walkParagraphs([table])) touch(p);
  return found.length;
}
