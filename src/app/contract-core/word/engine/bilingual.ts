import { strongDirection } from './direction';
import { Paragraph, paragraphText, Table, Wrap, newParagraph } from './model';
import { newTable, setTableBorders } from './table-ops';
import { attr, child, make, W_NS, withProp } from './xml';
import { Side } from './bilingual.enum';

export { Side };

/**
 * Bilingual contracts: Arabic and English side by side in a borderless two-column table, Arabic
 * on the right (a right-to-left table, so its first cell is the Arabic one) and English on the
 * left. The table sits in a content control tagged so the editor finds it again after Word.
 */
export const BILINGUAL_TAG = 'wce-bilingual';

export interface BilingualRow {
  ar: Paragraph[];
  en: Paragraph[];
}

const sideOf = (p: Paragraph): Side | null => {
  const d = strongDirection(paragraphText(p));
  return d === 'rtl' ? Side.Ar : d === 'ltr' ? Side.En : null;
};

/**
 * Pairs the paragraphs into rows: alternating Arabic and English paragraphs pair up; a block of n
 * Arabic paragraphs followed by n English ones pairs in order; a paragraph without a partner gets
 * an empty cell. Paragraphs with no letters stay with the paragraph before them.
 */
export function pairParagraphs(paras: Paragraph[]): BilingualRow[] {
  const items = paras.filter(p => paragraphText(p).trim()).map(p => ({ p, side: sideOf(p) }));
  let last: Side = Side.Ar;
  for (const i of items) {
    i.side ??= last;
    last = i.side;
  }
  const sides = items.map(i => i.side as Side);
  const firstEn = sides.indexOf(Side.En);
  const block =
    firstEn > 0 &&
    firstEn * 2 === sides.length &&
    sides.slice(0, firstEn).every(s => s === Side.Ar) &&
    sides.slice(firstEn).every(s => s === Side.En);
  if (block)
    return items.slice(0, firstEn).map((a, k) => ({ ar: [a.p], en: [items[firstEn + k].p] }));
  const rows: BilingualRow[] = [];
  for (const i of items) {
    const row = rows[rows.length - 1];
    if (i.side === Side.Ar) {
      if (row && !row.en.length && row.ar.length && sideOf(i.p) === null) row.ar.push(i.p);
      else rows.push({ ar: [i.p], en: [] });
    } else if (row && !row.en.length) row.en.push(i.p);
    else if (row && sideOf(i.p) === null) row.en.push(i.p);
    else rows.push({ ar: [], en: [i.p] });
  }
  return rows;
}

const withDirection = (p: Paragraph, rtl: boolean): Paragraph => {
  let pPr = withProp(p.pPr, 'pPr', 'sectPr', null);
  pPr = withProp(pPr, 'pPr', 'numPr', null);
  pPr = withProp(pPr, 'pPr', 'bidi', rtl ? make('bidi') : null);
  return { ...p, pPr, wrap: null };
};

/** The rows as a full-width borderless table; `width` is the text width in twips. */
export function bilingualTable(rows: BilingualRow[], width: number): Table {
  const t = newTable(Math.max(1, rows.length), 2, width, true);
  setTableBorders(t, false);
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblW', make('tblW', { w: '5000', type: 'pct' }));
  t.tblPr = withProp(t.tblPr, 'tblPr', 'tblLayout', make('tblLayout', { type: 'fixed' }));
  rows.forEach((row, r) => {
    const [arCell, enCell] = t.rows[r].cells;
    arCell.blocks = row.ar.length
      ? row.ar.map(p => withDirection(p, true))
      : [newParagraph(withProp(null, 'pPr', 'bidi', make('bidi')))];
    enCell.blocks = row.en.length ? row.en.map(p => withDirection(p, false)) : [newParagraph()];
  });
  return t;
}

/** The block-level content control that marks a bilingual table. */
export function bilingualWrap(alias: string, parent: Wrap | null): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  pr.append(
    make('alias', { val: alias }),
    make('tag', { val: BILINGUAL_TAG }),
    make('id', { val: String(Math.floor(Math.random() * 1e9)) })
  );
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent };
}

/**
 * A bilingual table: one the editor made, or any two-column table whose first column is mostly
 * Arabic and second mostly English (or the reverse in a left-to-right table).
 */
export function isBilingual(t: Table): boolean {
  for (let w = t.wrap; w; w = w.parent) {
    if (
      w.el.localName === 'sdt' &&
      w.el.namespaceURI === W_NS &&
      attr(child(child(w.el, 'sdtPr'), 'tag'), 'val') === BILINGUAL_TAG
    )
      return true;
  }
  if (!t.rows.length || t.rows.some(r => r.cells.length !== 2)) return false;
  let votes = 0;
  let counted = 0;
  for (const r of t.rows) {
    const [a, b] = r.cells.map(c =>
      strongDirection(c.blocks.map(x => (x.type === 'p' ? paragraphText(x) : '')).join(' '))
    );
    if (!a || !b) continue;
    counted++;
    if (a !== b) votes++;
  }
  return counted > 0 && votes / counted >= 0.6;
}
