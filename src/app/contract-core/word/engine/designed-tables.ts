/**
 * Ready-made table designs: a look (where the lines go, how the header and rows are coloured) in a
 * colour theme, applied to a new table from the catalogue or to a table already in the document.
 * Every colour is written into the table itself as direct cell and border formatting, so Word shows
 * the table as the preview does, whatever table style it carries.
 */
import { BilingualText, GalleryLang, paragraph } from './building-blocks';
import { DesignCell, DesignTheme } from './designed-blocks';
import { Editor, setRunFlag } from './editor';
import { Table, TableCell, walkParagraphs } from './model';
import { newTable, rowSlots, setCellShade } from './table-ops';
import { child, make, withProp } from './xml';

/** Where a design draws lines and how it colours the header and the rows. */
export enum TableDesignLook {
  /** Every line light, a solid header, every other row washed. */
  Banded = 'banded',
  /** Every line in the theme colour, a washed header. */
  Grid = 'grid',
  /** Rules between the rows only, the header underlined in the theme colour. */
  Lines = 'lines',
  /** No lines, a solid header and washed bands. */
  Band = 'band',
  /** A strong outer frame, light lines inside, a washed header and first column. */
  Boxed = 'boxed',
  /** No lines but a rule under the header and above the totals. */
  Minimal = 'minimal',
}

export interface DesignedTable {
  id: string;
  name: BilingualText;
  description: BilingualText;
  head: readonly DesignCell[];
  rows: readonly (readonly DesignCell[])[];
  /** How many of the last rows are totals. */
  totals?: number;
  /** Rows tall enough to sign in. */
  tallRows?: boolean;
}

/** What a design needs to know about the table's rows. */
export interface TableDesignShape {
  totals: number;
}

const TALL_ROW_TWIPS = '900';
/** Eighths of a point. */
const SZ = { light: '4', strong: '8', frame: '12', rule: '12' } as const;
const SIDES = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'] as const;
type Side = (typeof SIDES)[number];
type Line = { sz: string; color: string } | null;

interface LookSpec {
  borders: (t: DesignTheme) => Partial<Record<Side, Line>>;
  headFill: (t: DesignTheme) => string | null;
  headText: (t: DesignTheme) => string;
  band: boolean;
  /** A rule under the header row, drawn on its cells. */
  headRule: boolean;
  firstColumnFill: boolean;
}

const all = (sz: string, color: string): Partial<Record<Side, Line>> =>
  Object.fromEntries(SIDES.map(s => [s, { sz, color }]));

const LOOKS: Record<TableDesignLook, LookSpec> = {
  [TableDesignLook.Banded]: {
    borders: t => all(SZ.light, t.line),
    headFill: t => t.primary,
    headText: t => t.onPrimary,
    band: true,
    headRule: false,
    firstColumnFill: false,
  },
  [TableDesignLook.Grid]: {
    borders: t => all(SZ.strong, t.primary),
    headFill: t => t.soft,
    headText: t => t.primary,
    band: false,
    headRule: false,
    firstColumnFill: false,
  },
  [TableDesignLook.Lines]: {
    borders: t => ({ top: { sz: SZ.light, color: t.line }, bottom: { sz: SZ.light, color: t.line }, insideH: { sz: SZ.light, color: t.line } }),
    headFill: () => null,
    headText: t => t.primary,
    band: false,
    headRule: true,
    firstColumnFill: false,
  },
  [TableDesignLook.Band]: {
    borders: () => ({}),
    headFill: t => t.primary,
    headText: t => t.onPrimary,
    band: true,
    headRule: false,
    firstColumnFill: false,
  },
  [TableDesignLook.Boxed]: {
    borders: t => ({ ...all(SZ.light, t.line), top: { sz: SZ.frame, color: t.primary }, left: { sz: SZ.frame, color: t.primary }, bottom: { sz: SZ.frame, color: t.primary }, right: { sz: SZ.frame, color: t.primary } }),
    headFill: t => t.soft,
    headText: t => t.primary,
    band: false,
    headRule: false,
    firstColumnFill: true,
  },
  [TableDesignLook.Minimal]: {
    borders: () => ({}),
    headFill: () => null,
    headText: t => t.primary,
    band: false,
    headRule: true,
    firstColumnFill: false,
  },
};

function tableBorders(lines: Partial<Record<Side, Line>>): Element {
  const el = make('tblBorders');
  for (const side of SIDES) {
    const line = lines[side];
    el.appendChild(line ? make(side, { val: 'single', sz: line.sz, space: '0', color: line.color }) : make(side, { val: 'nil' }));
  }
  return el;
}

function cellRule(cell: TableCell, side: 'top' | 'bottom', color: string | null) {
  const own = child(cell.tcPr, 'tcBorders');
  const el = make('tcBorders');
  for (const c of Array.from(own?.children ?? []))
    if (c.localName !== side) el.appendChild(c.cloneNode(true));
  if (color) el.appendChild(make(side, { val: 'single', sz: SZ.rule, space: '0', color }));
  cell.tcPr = withProp(cell.tcPr, 'tcPr', 'tcBorders', el.children.length ? el : null);
}

/** Sets the colour (or the theme default when null) and boldness of every run in a cell, the paragraph mark included. */
function textLook(cell: TableCell, color: string | null, bold: boolean) {
  for (const p of walkParagraphs(cell.blocks)) {
    for (const i of p.inlines) {
      if (i.kind !== 'text') continue;
      let rPr = withProp(i.rPr, 'rPr', 'color', color ? make('color', { val: color }) : null);
      rPr = setRunFlag(rPr, ['b', 'bCs'], bold);
      i.rPr = rPr;
    }
    const mark = withProp(child(p.pPr, 'rPr'), 'rPr', 'color', color ? make('color', { val: color }) : null);
    p.pPr = withProp(p.pPr, 'pPr', 'rPr', setRunFlag(mark, ['b', 'bCs'], bold));
  }
}

/**
 * Gives `t` a design in place: its borders, the header (the first row) and the row colours. The
 * last `shape.totals` rows read as totals. Cell sizes, merges and text stay as they are.
 */
export function applyTableDesign(t: Table, look: TableDesignLook, theme: DesignTheme, shape: TableDesignShape = { totals: 0 }) {
  const spec = LOOKS[look];
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblBorders', tableBorders(spec.borders(theme)));
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblStyle', null);
  const body = t.rows.length - 1;
  t.rows.forEach((row, r) => {
    const head = r === 0;
    const total = !head && r > body - shape.totals;
    const banded = spec.band && !head && !total && r % 2 === 0;
    for (const [c, slot] of rowSlots(row).entries()) {
      const cell = slot.cell;
      const firstColumn = spec.firstColumnFill && c === 0 && !head;
      const fill = head ? spec.headFill(theme) : total || banded || firstColumn ? theme.soft : null;
      setCellShade(cell, fill);
      if (head || total || firstColumn) textLook(cell, head ? spec.headText(theme) : firstColumn ? theme.primary : null, true);
      cellRule(cell, 'bottom', head && spec.headRule ? theme.primary : null);
      cellRule(cell, 'top', total && r === body - shape.totals + 1 && spec.headRule ? theme.primary : null);
    }
  });
  t.rows[0].trPr = withProp(t.rows[0].trPr, 'trPr', 'tblHeader', make('tblHeader'));
}

const text = (cell: DesignCell, lang: GalleryLang) => (typeof cell === 'string' ? cell : cell[lang]);

/** A catalogue table in one language, look and theme, as wide as the text column. */
export function designedTable(ed: Editor, spec: DesignedTable, look: TableDesignLook, theme: DesignTheme, lang: GalleryLang): Table {
  const t = newTable(spec.rows.length + 1, spec.head.length, ed.doc.contentWidthTwips(), lang === GalleryLang.Ar);
  const spacing = make('spacing', { before: '60', after: '60' });
  [spec.head, ...spec.rows].forEach((cells, r) =>
    cells.forEach((cell, c) => {
      t.rows[r].cells[c].blocks = [paragraph(text(cell, lang), lang, ed, withProp(null, 'pPr', 'spacing', spacing.cloneNode(true) as Element))];
    })
  );
  if (spec.tallRows)
    for (const row of t.rows.slice(1))
      row.trPr = withProp(row.trPr, 'trPr', 'trHeight', make('trHeight', { val: TALL_ROW_TWIPS, hRule: 'atLeast' }));
  applyTableDesign(t, look, theme, { totals: spec.totals ?? 0 });
  return t;
}

/** Inserts a catalogue table at the caret as one undo step. False in a table or where tables cannot go. */
export function insertDesignedTable(ed: Editor, spec: DesignedTable, look: TableDesignLook, theme: DesignTheme, lang: GalleryLang): boolean {
  if (ed.cellAt()) return false;
  let done = false;
  ed.group(() => {
    done = ed.insertBlocks([designedTable(ed, spec, look, theme, lang), paragraph('', lang, ed)]);
  });
  return done;
}

/** Gives the table at the caret a design as one undo step. False outside a table. */
export function restyleTableAtCaret(ed: Editor, look: TableDesignLook, theme: DesignTheme): boolean {
  if (!ed.cellAt()) return false;
  ed.restyleTable(t => applyTableDesign(t, look, theme));
  return true;
}
