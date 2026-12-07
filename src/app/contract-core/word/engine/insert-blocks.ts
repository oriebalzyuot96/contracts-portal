/**
 * Ready-made blocks of Word's Insert tab that are plain WordprocessingML: drop caps (a w:framePr
 * paragraph holding the first letter), text converted to a table and back, Quick Tables and a
 * signature line block. The editor places what these build and records the undo step.
 */
import { toArabicDigits } from './date-formats';
import { Block, Inline, newParagraph, Paragraph, Table, TableCell, walkParagraphs, setPPr } from './model';
import {
  gridOf,
  mergeCells,
  newTable,
  resizeColumn,
  rowSlots,
  setCellShade,
  setRowHeight,
  setTableBorders,
  toggleHeaderRow,
} from './table-ops';
import { attr, child, make, numAttr, withProp } from './xml';
import { DropCapMode, TableLang } from './insert-blocks.enum';

export { DropCapMode, TableLang };

// ---- drop cap ----

export interface DropCapSpec {
  mode: DropCapMode;
  /** Lines the letter drops, 1 to 10. */
  lines: number;
  /** Space between the letter and the text, in twips. */
  distance: number;
}

export const NO_DROP_CAP: DropCapSpec = { mode: DropCapMode.None, lines: 3, distance: 0 };
export const MAX_DROP_LINES = 10;

/** Word's drop cap: 1.34 times the dropped lines' height, on an exact line as tall as those lines. */
const CAP_TO_LINES = 1.34;
const SINGLE_LINE = 1.15;
const CAP_DROP_PROPS = [
  'numPr',
  'sectPr',
  'pBdr',
  'shd',
  'ind',
  'spacing',
  'jc',
  'framePr',
  'keepNext',
  'pPrChange',
  'rPr',
  'textAlignment',
  'contextualSpacing',
];
const CAP_RUN_PROPS = ['sz', 'szCs', 'position'];

export function isDropCap(b: Block | undefined): b is Paragraph {
  return b?.type === 'p' && /^(drop|margin)$/.test(attr(child(b.pPr, 'framePr'), 'dropCap') ?? '');
}

export function dropCapSpec(p: Paragraph): DropCapSpec {
  const f = child(p.pPr, 'framePr');
  const lines = Math.min(MAX_DROP_LINES, Math.max(1, numAttr(f, 'lines') ?? 3));
  return {
    mode: attr(f, 'dropCap') === DropCapMode.Margin ? DropCapMode.Margin : DropCapMode.Drop,
    lines,
    distance: numAttr(f, 'hSpace') ?? 0,
  };
}

function firstGrapheme(text: string): string {
  for (const g of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text))
    return g.segment;
  return '';
}

const strip = (el: Element | null, container: 'pPr' | 'rPr', names: string[]) =>
  names.reduce((acc, n) => withProp(acc, container, n, null), el);

/**
 * Takes the first letter off `text` into a new drop cap paragraph to go before it, or returns
 * null when the paragraph does not start with a letter. `sizePt` is the size of the body text.
 */
export function makeDropCap(text: Paragraph, spec: DropCapSpec, sizePt: number): Paragraph | null {
  if (spec.mode === DropCapMode.None) return null;
  const index = text.inlines.findIndex(i => i.kind !== 'hidden');
  const first = text.inlines[index];
  if (first?.kind !== 'text' || !first.text.trim()) return null;
  const letter = firstGrapheme(first.text);
  if (!letter.trim()) return null;
  const lines = Math.min(MAX_DROP_LINES, Math.max(1, Math.round(spec.lines)));
  const lineHeight = lines * sizePt * SINGLE_LINE;
  const gap: Record<string, string> =
    spec.distance > 0 ? { hSpace: String(Math.round(spec.distance)) } : {};
  const frame = make('framePr', {
    dropCap: spec.mode,
    lines: String(lines),
    ...gap,
    wrap: 'around',
    vAnchor: 'text',
    hAnchor: 'text',
  });
  let pPr = strip(text.pPr, 'pPr', CAP_DROP_PROPS);
  pPr = withProp(pPr, 'pPr', 'keepNext', make('keepNext'));
  pPr = withProp(pPr, 'pPr', 'framePr', frame);
  pPr = withProp(
    pPr,
    'pPr',
    'spacing',
    make('spacing', {
      before: '0',
      after: '0',
      line: String(Math.round(lineHeight * 20)),
      lineRule: 'exact',
    })
  );
  pPr = withProp(pPr, 'pPr', 'textAlignment', make('textAlignment', { val: 'baseline' }));
  const half = String(Math.round(lineHeight * CAP_TO_LINES * 2));
  let rPr = withProp(first.rPr, 'rPr', 'sz', make('sz', { val: half }));
  rPr = withProp(rPr, 'rPr', 'szCs', make('szCs', { val: half }));
  const cap = newParagraph(pPr);
  cap.inlines = [{ kind: 'text', text: letter, rPr, wrap: null }];
  first.text = first.text.slice(letter.length);
  if (!first.text) text.inlines.splice(index, 1);
  return cap;
}

/** Puts a drop cap's letters back at the start of its paragraph, in the formatting of the text there. */
export function foldDropCap(cap: Paragraph, text: Paragraph) {
  const next = text.inlines.find(i => i.kind === 'text');
  const back = cap.inlines.map(
    (i): Inline =>
      i.kind === 'text'
        ? {
            ...i,
            rPr: next ? next.rPr : strip(i.rPr, 'rPr', CAP_RUN_PROPS),
            wrap: next?.wrap ?? null,
          }
        : i
  );
  text.inlines.unshift(...back);
}

// ---- text to table and back ----

/** A separator: '\t' for tabs, '\n' for paragraph marks, otherwise the character itself. */
export type Separator = string;
export const TAB_SEP = '\t';
export const PARA_SEP = '\n';
export const COMMA_SEP = ',';

const CELL_DROP_PROPS = ['sectPr', 'numPr', 'framePr', 'pPrChange'];

/** The paragraph's inlines cut at every separator, formatting kept. */
export function splitAtSeparator(p: Paragraph, sep: Separator): Inline[][] {
  const out: Inline[][] = [[]];
  for (const i of p.inlines) {
    if (sep === TAB_SEP && i.kind === 'tab') out.push([]);
    else if (sep !== TAB_SEP && sep !== PARA_SEP && i.kind === 'text' && i.text.includes(sep)) {
      i.text.split(sep).forEach((piece, k) => {
        if (k) out.push([]);
        if (piece) out[out.length - 1].push({ ...i, text: piece });
      });
    } else out[out.length - 1].push(i);
  }
  return out;
}

/** Word's guess at the column count: the most fields any paragraph has, one for paragraph marks. */
export function guessColumns(paras: Paragraph[], sep: Separator): number {
  if (sep === PARA_SEP || !sep) return 1;
  return paras.reduce((n, p) => Math.max(n, splitAtSeparator(p, sep).length), 1);
}

/**
 * The paragraphs as a table of `cols` columns. Each paragraph starts a row (with paragraph marks as
 * the separator, the paragraphs fill the cells in order); a paragraph with more fields than
 * columns carries on in the next row.
 */
export function textToTable(
  paras: Paragraph[],
  sep: Separator,
  cols: number,
  width: number,
  bidi: boolean
): Table {
  const fields: { inlines: Inline[]; pPr: Element | null }[][] = [];
  const pPrOf = (p: Paragraph) => strip(p.pPr, 'pPr', CELL_DROP_PROPS);
  if (sep === PARA_SEP) {
    const all = paras.map(p => ({ inlines: p.inlines, pPr: pPrOf(p) }));
    for (let i = 0; i < all.length; i += cols) fields.push(all.slice(i, i + cols));
  } else {
    for (const p of paras) {
      const parts = splitAtSeparator(p, sep).map(inlines => ({ inlines, pPr: pPrOf(p) }));
      for (let i = 0; i < parts.length; i += cols) fields.push(parts.slice(i, i + cols));
    }
  }
  const t = newTable(Math.max(1, fields.length), cols, width, bidi);
  fields.forEach((row, r) =>
    row.forEach((f, c) => {
      const para = newParagraph(f.pPr);
      para.inlines = f.inlines;
      t.rows[r].cells[c].blocks = [para];
    })
  );
  return t;
}

/** The table as paragraphs, one per row with the cells joined by the separator; nested tables too. */
export function tableToText(t: Table, sep: Separator): Paragraph[] {
  const out: Paragraph[] = [];
  const mark = (): Inline =>
    sep === TAB_SEP
      ? { kind: 'tab', rPr: null, wrap: null }
      : { kind: 'text', text: sep, rPr: null, wrap: null };
  const cellParas = (cell: TableCell): Paragraph[] =>
    cell.blocks.flatMap(b => (b.type === 'p' ? [b] : b.type === 'tbl' ? tableToText(b, sep) : []));
  const fresh = (from: Paragraph | undefined) => {
    const p = newParagraph(strip(from?.pPr ?? null, 'pPr', ['cnfStyle', 'sectPr']));
    out.push(p);
    return p;
  };
  for (const row of t.rows) {
    const cells = rowSlots(row).map(s => cellParas(s.cell));
    if (sep === PARA_SEP) {
      for (const list of cells) for (const p of list) fresh(p).inlines = [...p.inlines];
      continue;
    }
    let line = fresh(cells[0]?.[0]);
    cells.forEach((list, c) => {
      if (c) line.inlines.push(mark());
      list.forEach((p, k) => {
        if (k) line = fresh(p);
        line.inlines.push(...p.inlines);
      });
    });
  }
  return out;
}

// ---- quick tables ----

export enum QuickTable {
  Calendar = 'calendar',
  List = 'list',
  Payments = 'payments',
  Parties = 'parties',
  Matrix = 'matrix',
  Double = 'double',
}

const HEADER_SHADE = 'E7E9EC';
const SIGN_ROW_TWIPS = 720;
const GAP_COLUMN_TWIPS = 360;

const QUICK_TEXT: Record<TableLang, Record<string, string[]>> = {
  ar: {
    list: ['البند', 'الكمية'],
    listRows: ['الكتب', 'المجلات', 'الدفاتر', 'الأقلام'],
    payments: ['رقم الدفعة', 'المبلغ', 'تاريخ الاستحقاق'],
    total: ['الإجمالي'],
    parties: ['الطرف', 'الاسم', 'الصفة', 'التوقيع'],
    partyRows: ['الطرف الأول', 'الطرف الثاني'],
    matrix: ['أ', 'ب', 'ج', 'د'],
    double: ['الفئة', 'القيمة'],
  },
  en: {
    list: ['Item', 'Needed'],
    listRows: ['Books', 'Magazines', 'Notebooks', 'Pens'],
    payments: ['Instalment no.', 'Amount', 'Due date'],
    total: ['Total'],
    parties: ['Party', 'Name', 'Capacity', 'Signature'],
    partyRows: ['First party', 'Second party'],
    matrix: ['A', 'B', 'C', 'D'],
    double: ['Class', 'Value'],
  },
};

function fillCell(cell: TableCell, text: string, bold = false) {
  const p = cell.blocks.find((b): b is Paragraph => b.type === 'p') ?? newParagraph();
  const rPr = bold
    ? withProp(withProp(null, 'rPr', 'b', make('b')), 'rPr', 'bCs', make('bCs'))
    : null;
  p.inlines = text ? [{ kind: 'text', text, rPr, wrap: null }] : [];
  cell.blocks = [p];
}

function fillRows(t: Table, rows: string[][], header: number) {
  rows.forEach((cells, r) => {
    const slots = rowSlots(t.rows[r]);
    cells.forEach((text, c) => slots[c] && fillCell(slots[c].cell, text, r < header));
    if (r < header) for (const s of slots) setCellShade(s.cell, HEADER_SHADE);
  });
  for (let r = 0; r < header; r++) toggleHeaderRow(t, r);
}

function calendar(lang: TableLang, now: Date, width: number, bidi: boolean): Table {
  const year = now.getFullYear();
  const month = now.getMonth();
  const loc = lang === TableLang.Ar ? 'ar-u-ca-gregory-nu-latn' : 'en-u-ca-gregory';
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + days) / 7);
  const t = newTable(weeks + 2, 7, width, bidi);
  const dayName = new Intl.DateTimeFormat(loc, { weekday: 'short' });
  const names = Array.from({ length: 7 }, (_, d) => dayName.format(new Date(2023, 0, 1 + d)));
  const rows: string[][] = [
    [new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric' }).format(first)],
    names,
  ];
  for (let w = 0; w < weeks; w++) {
    rows.push(
      Array.from({ length: 7 }, (_, d) => {
        const n = w * 7 + d - first.getDay() + 1;
        return n >= 1 && n <= days
          ? lang === TableLang.Ar
            ? toArabicDigits(String(n))
            : String(n)
          : '';
      })
    );
  }
  fillRows(t, rows, 2);
  mergeCells(t, 0, 0, 0, 6);
  return t;
}

/** One of the Quick Tables gallery's tables, in Arabic or English, at the given width in twips. */
export function quickTable(
  kind: QuickTable,
  lang: TableLang,
  width: number,
  now = new Date()
): Table {
  const bidi = lang === TableLang.Ar;
  const q = QUICK_TEXT[lang];
  const num = (n: number) => (lang === TableLang.Ar ? toArabicDigits(String(n)) : String(n));
  switch (kind) {
    case QuickTable.Calendar:
      return calendar(lang, now, width, bidi);
    case QuickTable.List: {
      const t = newTable(q['listRows'].length + 1, 2, width, bidi);
      fillRows(t, [q['list'], ...q['listRows'].map((item, i) => [item, num(i + 1)])], 1);
      return t;
    }
    case QuickTable.Payments: {
      const t = newTable(5, 3, width, bidi);
      fillRows(t, [q['payments'], [num(1)], [num(2)], [num(3)], q['total']], 1);
      fillCell(t.rows[4].cells[0], q['total'][0], true);
      return t;
    }
    case QuickTable.Parties: {
      const t = newTable(3, 4, width, bidi);
      fillRows(t, [q['parties'], ...q['partyRows'].map(r => [r])], 1);
      for (const row of t.rows.slice(1)) setRowHeight(row, SIGN_ROW_TWIPS);
      return t;
    }
    case QuickTable.Matrix: {
      const t = newTable(5, 5, width, bidi);
      fillRows(t, [['', ...q['matrix']]], 1);
      q['matrix'].forEach((m, i) => fillCell(t.rows[i + 1].cells[0], m, true));
      return t;
    }
    case QuickTable.Double: {
      const t = newTable(5, 5, width, bidi);
      fillRows(t, [[...q['double'], '', ...q['double']]], 1);
      const grid = gridOf(t);
      const spare = (grid[2] - GAP_COLUMN_TWIPS) / 2;
      resizeColumn(t, grid, 1, spare);
      resizeColumn(t, gridOf(t), 2, -spare);
      for (const row of t.rows) {
        const gap = row.cells[2];
        setCellShade(gap, null);
        gap.tcPr = withProp(gap.tcPr, 'tcPr', 'tcBorders', borders({ top: 'nil', bottom: 'nil' }));
      }
      return t;
    }
  }
}

function borders(sides: Record<string, string>): Element {
  const el = make('tcBorders');
  for (const side of ['top', 'left', 'bottom', 'right']) {
    const val = sides[side];
    if (val)
      el.appendChild(
        val === 'nil'
          ? make(side, { val: 'nil' })
          : make(side, { val, sz: '8', space: '0', color: 'auto' })
      );
  }
  return el;
}

// ---- signature line ----

export interface SignatureLineSpec {
  name: string;
  title: string;
  email: string;
  /** Shown to the signer by Word; kept as the block's description, not on the page. */
  instructions: string;
  showDate: boolean;
  lang: TableLang;
}

/** The block's caption, which also tells a signature line apart from other tables. */
export const SIGNATURE_LINE_CAPTION = 'Signature Line';
const LINE_WIDTH_TWIPS = 4320;
const SIGN_SPACE_TWIPS = 900;

/**
 * Word's signature line as a borderless one-column table: a tall cell with an X over the line
 * (its bottom border), then the signer's name, title and e-mail and, when asked, a date to fill.
 */
export function signatureLineTable(spec: SignatureLineSpec): Table {
  const ar = spec.lang === TableLang.Ar;
  const lines = [spec.name.trim(), spec.title.trim(), spec.email.trim()];
  const rows: { text: string; bold?: boolean }[] = [
    { text: 'X' },
    { text: lines[0], bold: true },
    { text: lines[1] },
    { text: lines[2] },
  ].filter((r, i) => !i || r.text);
  if (spec.showDate)
    rows.push({ text: ar ? 'التاريخ: ____/____/________' : 'Date: ____/____/________' });
  const t = newTable(rows.length, 1, LINE_WIDTH_TWIPS, ar);
  setTableBorders(t, false);
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblLayout', make('tblLayout', { type: 'fixed' }));
  t.tblPr = withProp(
    t.tblPr,
    'tblPr',
    'tblCaption',
    make('tblCaption', { val: SIGNATURE_LINE_CAPTION })
  );
  if (spec.instructions.trim())
    t.tblPr = withProp(
      t.tblPr,
      'tblPr',
      'tblDescription',
      make('tblDescription', { val: spec.instructions.trim() })
    );
  rows.forEach((r, i) => fillCell(t.rows[i].cells[0], r.text, r.bold));
  const signCell = t.rows[0].cells[0];
  signCell.tcPr = withProp(signCell.tcPr, 'tcPr', 'tcBorders', borders({ bottom: 'single' }));
  signCell.tcPr = withProp(signCell.tcPr, 'tcPr', 'vAlign', make('vAlign', { val: 'bottom' }));
  setRowHeight(t.rows[0], SIGN_SPACE_TWIPS);
  for (const p of walkParagraphs([t]))
    setPPr(p, withProp(p.pPr, 'pPr', 'spacing', make('spacing', { before: '0', after: '0' })));
  return t;
}

export const isSignatureLine = (t: Table) =>
  attr(child(t.tblPr, 'tblCaption'), 'val') === SIGNATURE_LINE_CAPTION;
