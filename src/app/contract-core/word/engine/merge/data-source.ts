/**
 * The records of a mail merge, read from a CSV or Excel file in the browser: the first non-empty
 * row names the columns, every later row is one record. No values leave the device.
 */
import { checkLimits } from '../package-zip';
import { loadZip } from '../zip';
import { DataFileError } from './merge.enum';

export { DataFileError };

export interface MergeTable {
  columns: string[];
  rows: string[][];
}

export class DataFileFailure extends Error {
  constructor(readonly code: DataFileError) {
    super(code);
  }
}

const DELIMITERS = [',', ';', '\t', '|'];

/** The delimiter used most on the first line, quoted text aside; a comma when none is used. */
function delimiterOf(text: string): string {
  const counts = new Map(DELIMITERS.map(d => [d, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  let best = ',';
  for (const [d, n] of counts) if (n > counts.get(best)!) best = d;
  return best;
}

/** RFC 4180 rows: quoted fields may hold the delimiter, line breaks and doubled quotes. */
function csvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && !field) quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

/** Column names that are unique and never empty, so each can be chosen on its own. */
function headers(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const name = h.trim() || `Column ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name} ${n}` : name;
  });
}

function table(grid: string[][]): MergeTable {
  const filled = grid.filter(r => r.some(c => c.trim()));
  if (filled.length < 2) throw new DataFileFailure(DataFileError.Empty);
  const width = Math.max(...filled.map(r => r.length));
  const columns = headers(Array.from({ length: width }, (_, i) => filled[0][i] ?? ''));
  const rows = filled.slice(1).map(r => columns.map((_, i) => (r[i] ?? '').trim()));
  return { columns, rows };
}

export function parseCsv(text: string): MergeTable {
  const body = text.replace(/^﻿/, '');
  return table(csvRows(body, delimiterOf(body)));
}

/** UTF-8 when the bytes are valid UTF-8; otherwise the Arabic Windows code page older Excel saves. */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1256').decode(bytes);
  }
}

// ---- Excel ----

const parseXml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const named = (root: ParentNode, name: string) =>
  [...(root as Element).getElementsByTagName('*')].filter(e => e.localName === name);
const kids = (el: Element, name: string) => [...el.children].filter(e => e.localName === name);

/** Built-in number formats that show a date (14-22 and the East Asian 45-47). */
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** A custom format shows a date when it uses d, m or y outside quotes, colours and escapes. */
function isDateCode(code: string): boolean {
  const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  return /[dmy]/i.test(plain) && !/[#0?]/.test(plain.replace(/[dmyhs:./\- ]/gi, ''));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** An Excel serial date as yyyy-mm-dd, with hh:mm when it carries a time of day. */
export function excelDate(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400000);
  const d = new Date(ms);
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return d.getUTCHours() || d.getUTCMinutes() ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : day;
}

/** A stored number as people typed it: binary rounding noise such as 0.30000000000000004 dropped. */
const numberText = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Number(n.toPrecision(15))) : v;
};

/** The zero-based column of a cell reference such as "AB12". */
function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.toUpperCase()) {
    if (ch < 'A' || ch > 'Z') break;
    n = n * 26 + ch.charCodeAt(0) - 64;
  }
  return n - 1;
}

/** The text of a shared or inline string; phonetic guides are left out. */
const stringText = (si: Element) =>
  named(si, 't')
    .filter(t => t.parentElement?.localName !== 'rPh')
    .map(t => t.textContent ?? '')
    .join('');

/** The first worksheet of an .xlsx workbook. */
export async function readXlsx(bytes: ArrayBuffer | Uint8Array): Promise<MergeTable> {
  const JSZip = await loadZip();
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try {
    zip = await JSZip.loadAsync(bytes);
    checkLimits(zip);
  } catch {
    throw new DataFileFailure(DataFileError.Unreadable);
  }
  const text = async (path: string) => (await zip.file(path)?.async('string')) ?? null;
  const workbook = await text('xl/workbook.xml');
  if (!workbook) throw new DataFileFailure(DataFileError.Unreadable);

  const sheet = named(parseXml(workbook), 'sheet')[0];
  const relId = sheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const rels = parseXml((await text('xl/_rels/workbook.xml.rels')) ?? '<Relationships/>');
  const target = named(rels, 'Relationship').find(r => r.getAttribute('Id') === relId)?.getAttribute('Target');
  const path = !target ? 'xl/worksheets/sheet1.xml' : target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const sheetXml = await text(path);
  if (!sheetXml) throw new DataFileFailure(DataFileError.Unreadable);

  const shared = named(parseXml((await text('xl/sharedStrings.xml')) ?? '<sst/>'), 'si').map(stringText);
  const styles = parseXml((await text('xl/styles.xml')) ?? '<styleSheet/>');
  const custom = new Map(named(styles, 'numFmt').map(f => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']));
  const xfs = named(styles, 'cellXfs')[0];
  const dateStyles = (xfs ? kids(xfs, 'xf') : []).map(xf => {
    const id = Number(xf.getAttribute('numFmtId') ?? 0);
    return DATE_FORMATS.has(id) || (custom.has(id) && isDateCode(custom.get(id)!));
  });

  const grid: string[][] = [];
  for (const row of named(parseXml(sheetXml), 'row')) {
    const values: string[] = [];
    let next = 0;
    for (const c of kids(row, 'c')) {
      const ref = c.getAttribute('r');
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      const v = kids(c, 'v')[0]?.textContent ?? '';
      const type = c.getAttribute('t');
      let value: string;
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = kids(c, 'is')[0] ? stringText(kids(c, 'is')[0]) : '';
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (type === 'str' || type === 'e' || type === 'd') value = v;
      else if (v && dateStyles[Number(c.getAttribute('s') ?? 0)]) value = excelDate(Number(v));
      else value = v ? numberText(v) : '';
      values[col] = value;
    }
    grid.push(Array.from(values, x => x ?? ''));
  }
  return table(grid);
}

export const DATA_FILE_ACCEPT = '.csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The records of a chosen file: .xlsx as a workbook, anything else as delimited text. */
export async function readDataFile(file: File): Promise<MergeTable> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new DataFileFailure(DataFileError.Empty);
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (zipped) return readXlsx(bytes);
  if (/\.xls$/i.test(file.name)) throw new DataFileFailure(DataFileError.Unsupported);
  return parseCsv(decodeText(bytes));
}
