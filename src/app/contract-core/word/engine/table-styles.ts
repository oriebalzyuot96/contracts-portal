/** The table style gallery: built-in table styles added to the document on use, and the w:tblLook options. */
import type { Table } from './model';
import { TABLE_STYLE_BODIES, type TableStyleGroup } from './table-style-catalog';
import { W_NS, attr, child, childrenNamed, make, parseXml, withProp } from './xml';

export interface TableLookOptions {
  firstRow: boolean;
  lastRow: boolean;
  firstColumn: boolean;
  lastColumn: boolean;
  bandedRows: boolean;
  bandedColumns: boolean;
}

export interface TableStyleChoice {
  id: string;
  name: string;
  /** Key of the translated name. */
  key: string;
  group: TableStyleGroup;
  /** The header and band fills of the preview, as RRGGBB. */
  head: string;
  band: string;
}

export const TABLE_STYLE_CHOICES: TableStyleChoice[] = Object.entries(TABLE_STYLE_BODIES).map(([id, b]) => ({
  id,
  name: b.name,
  key: b.key,
  group: b.group,
  head: b.head,
  band: b.band,
}));

const BITS: [keyof TableLookOptions, string, number][] = [
  ['firstRow', 'firstRow', 0x20],
  ['lastRow', 'lastRow', 0x40],
  ['firstColumn', 'firstColumn', 0x80],
  ['lastColumn', 'lastColumn', 0x100],
];

/** The look options of a table; a table with no w:tblLook shows the header row and the banded rows, as Word does. */
export function readTableLook(table: Table): TableLookOptions {
  const el = child(table.tblPr, 'tblLook');
  if (!el) return { firstRow: true, lastRow: false, firstColumn: false, lastColumn: false, bandedRows: true, bandedColumns: false };
  const bits = parseInt(attr(el, 'val') ?? '0', 16) || 0;
  const flag = (name: string, mask: number) => (attr(el, name) !== null ? attr(el, name) === '1' : (bits & mask) !== 0);
  return {
    firstRow: flag('firstRow', 0x20),
    lastRow: flag('lastRow', 0x40),
    firstColumn: flag('firstColumn', 0x80),
    lastColumn: flag('lastColumn', 0x100),
    bandedRows: !flag('noHBand', 0x200),
    bandedColumns: !flag('noVBand', 0x400),
  };
}

/** Writes the look options onto a table as w:tblLook, with the hexadecimal w:val Word 2007 reads. */
export function writeTableLook(table: Table, look: TableLookOptions): void {
  let bits = 0;
  for (const [key, , mask] of BITS) if (look[key]) bits |= mask;
  if (!look.bandedRows) bits |= 0x200;
  if (!look.bandedColumns) bits |= 0x400;
  const el = make('tblLook', {
    val: bits.toString(16).padStart(4, '0').toUpperCase(),
    firstRow: look.firstRow ? '1' : '0',
    lastRow: look.lastRow ? '1' : '0',
    firstColumn: look.firstColumn ? '1' : '0',
    lastColumn: look.lastColumn ? '1' : '0',
    noHBand: look.bandedRows ? '0' : '1',
    noVBand: look.bandedColumns ? '0' : '1',
  });
  table.tblPr = withProp(table.tblPr, 'tblPr', 'tblLook', el);
}

/** Writes down the look a table without w:tblLook shows, so a style picked alone keeps it when rendered. */
export function settleTableLook(table: Table): void {
  if (!child(table.tblPr, 'tblLook')) writeTableLook(table, readTableLook(table));
}

/** Adds a gallery style to a style sheet unless it is already there; returns whether it was added. */
export function ensureTableStyle(styles: Document, id: string): boolean {
  const body = TABLE_STYLE_BODIES[id];
  const root = styles.documentElement;
  if (!body || childrenNamed(root, 'style').some(s => attr(s, 'styleId') === id)) return false;
  const base = childrenNamed(root, 'style').some(s => attr(s, 'styleId') === 'TableNormal') ? '<w:basedOn w:val="TableNormal"/>' : '';
  const parsed = parseXml(
    `<w:style xmlns:w="${W_NS}" w:type="table" w:customStyle="1" w:styleId="${id}"><w:name w:val="${body.name}"/>${base}<w:uiPriority w:val="59"/>${body.xml}</w:style>`
  );
  root.appendChild(styles.importNode(parsed.documentElement, true));
  return true;
}

/** The id of the style a table uses, or null. */
export function tableStyleOf(table: Table): string | null {
  return attr(child(table.tblPr, 'tblStyle'), 'val');
}

export function setTableStyleId(table: Table, id: string | null): void {
  table.tblPr = withProp(table.tblPr, 'tblPr', 'tblStyle', id ? make('tblStyle', { val: id }) : null);
}
