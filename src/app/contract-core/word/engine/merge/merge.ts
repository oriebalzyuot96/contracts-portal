/**
 * Mail merge: which data column fills each placeholder, the values of one record, and the
 * generated contracts joined into one document. Filling itself is the template fill
 * (`fillBlocks`), so a merged contract reads exactly as the fill preview shows it.
 */
import { Block, duplicateBlock, newParagraph, setPPr } from '../model';
import { make, withProp } from '../xml';
import { MergeTable } from './data-source';

/** Placeholder key to the index of the column that fills it; null leaves the placeholder as it is. */
export type MergeMapping = Record<string, number | null>;

/** Letters and digits only, in lower case, so "Contract Number", contract_number and contract.number meet. */
export const matchName = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ً-ٟـ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The column each key is filled from: the column of the same name, else the one named like the
 * key's last part ("number" for contract.number). A column fills at most one key by name.
 */
export function autoMapping(keys: readonly string[], columns: readonly string[]): MergeMapping {
  const names = columns.map(matchName);
  const used = new Set<number>();
  const out: MergeMapping = {};
  const take = (name: string) => {
    const i = names.findIndex((n, at) => n === name && !used.has(at));
    if (i < 0) return null;
    used.add(i);
    return i;
  };
  for (const key of keys) out[key] = take(matchName(key));
  for (const key of keys) {
    const last = key.split('.').pop()!;
    if (out[key] === null && last !== key) out[key] = take(matchName(last));
  }
  return out;
}

/** The values of one record by placeholder key; blank cells and unmapped keys are left out. */
export function recordValues(row: readonly string[], mapping: MergeMapping): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, col] of Object.entries(mapping)) {
    const v = col === null ? '' : (row[col] ?? '').trim();
    if (v) out[key] = v;
  }
  return out;
}

/** Keys whose column is blank in at least one record, with how many records lack them. */
export function blanks(table: MergeTable, mapping: MergeMapping): Map<string, number> {
  const out = new Map<string, number>();
  for (const [key, col] of Object.entries(mapping)) {
    if (col === null) continue;
    const n = table.rows.filter(r => !(r[col] ?? '').trim()).length;
    if (n) out.set(key, n);
  }
  return out;
}

const RESERVED = /[\\/:*?"<>|\u0000-\u001f]+/g;

/**
 * A file name for record `index` (from 0): the value of the naming column, else the record number.
 * Names that repeat get the record number added so no file in the .zip replaces another.
 */
export function recordFileNames(table: MergeTable, column: number | null, base: string): string[] {
  const seen = new Set<string>();
  const width = String(table.rows.length).length;
  return table.rows.map((row, i) => {
    const number = String(i + 1).padStart(width, '0');
    const value = column === null ? '' : (row[column] ?? '').replace(RESERVED, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    let name = value ? `${value}` : `${base} ${number}`;
    if (seen.has(name.toLowerCase())) name = `${name} (${number})`;
    seen.add(name.toLowerCase());
    return `${name}.docx`;
  });
}

/** Each record's contract after the previous one, starting on a new page. */
export function joinRecords(records: Block[][]): Block[] {
  const out: Block[] = [];
  records.forEach((blocks, i) => {
    const copy = i ? blocks.map(b => duplicateBlock(b)) : blocks;
    if (i && copy.length) {
      const first = copy[0];
      const pageBreak = make('pageBreakBefore');
      if (first.type === 'p') setPPr(first, withProp(first.pPr, 'pPr', 'pageBreakBefore', pageBreak));
      else copy.unshift(newParagraph(withProp(null, 'pPr', 'pageBreakBefore', pageBreak)));
    }
    out.push(...copy);
  });
  return out;
}
