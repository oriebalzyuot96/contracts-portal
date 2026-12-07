/**
 * What a copied table puts on the system clipboard, so Word, Excel and other editors receive a
 * table: an HTML table with its widths, merges, shading and direction, and tab-separated text.
 */
import { duplicateBlock, paragraphText, setPPr, Table, TableCell, walkParagraphs } from './model';
import { freshShell } from './serializer';
import { gridOf, rowSlots } from './table-ops';
import { attr, child, withProp } from './xml';

const own = (e: Element | null) => (e ? (e.cloneNode(true) as Element) : null);

/**
 * A copy of a table that shares nothing with it: new block ids, its own property elements, and
 * paragraph and row shells without the w14 ids, which must stay unique in a document.
 */
export function freshTableCopy(t: Table): Table {
  const copy = duplicateBlock(t);
  const visit = (tbl: Table) => {
    tbl.shell = tbl.shell.cloneNode(false) as Element;
    tbl.tblPr = own(tbl.tblPr);
    tbl.tblGrid = own(tbl.tblGrid);
    for (const row of tbl.rows) {
      row.shell = freshShell(row.shell)!;
      row.trPr = own(row.trPr);
      row.head = row.head.map(e => e.cloneNode(true) as Element);
      for (const cell of row.cells) {
        cell.shell = cell.shell.cloneNode(false) as Element;
        cell.tcPr = own(cell.tcPr);
        for (const b of cell.blocks) {
          if (b.type === 'tbl') visit(b);
          else if (b.type === 'p') {
            b.shell = freshShell(b.shell);
            if (child(b.pPr, 'sectPr')) setPPr(b, withProp(b.pPr, 'pPr', 'sectPr', null));
          }
        }
      }
    }
  };
  visit(copy);
  return copy;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const cellLines = (cell: TableCell) => [...walkParagraphs(cell.blocks)].map(paragraphText);

const merge = (cell: TableCell): 'restart' | 'continue' | null => {
  const vm = child(cell.tcPr, 'vMerge');
  if (!vm) return null;
  return attr(vm, 'val') === 'restart' ? 'restart' : 'continue';
};

/** The tab-separated text of a table: a line per row, a tab between cells, the lines of a cell joined by spaces. */
export function tableText(t: Table): string {
  return t.rows.map(r => r.cells.map(c => cellLines(c).join(' ').replace(/\t/g, ' ')).join('\t')).join('\n');
}

/** The table as an HTML table that word processors and spreadsheets paste as a table. */
export function tableHtml(t: Table): string {
  const grid = gridOf(t);
  const bidi = child(t.tblPr, 'bidiVisual') !== null;
  const px = (twips: number) => `${Math.round(twips / 15)}px`;
  const rows = t.rows.map((row, r) => {
    const cells = rowSlots(row).flatMap(s => {
      if (merge(s.cell) === 'continue') return [];
      let down = 1;
      if (merge(s.cell) === 'restart')
        while (t.rows[r + down] && rowSlots(t.rows[r + down]).some(o => o.start === s.start && merge(o.cell) === 'continue')) down++;
      const width = grid.slice(s.start, s.start + s.span).reduce((a, b) => a + b, 0);
      const fill = attr(child(s.cell.tcPr, 'shd'), 'fill');
      const style = [`width:${px(width)}`, 'border:1px solid #000', 'padding:2px 5px', 'vertical-align:top'];
      if (fill && /^[0-9a-f]{6}$/i.test(fill)) style.push(`background:#${fill}`);
      const span = `${s.span > 1 ? ` colspan="${s.span}"` : ''}${down > 1 ? ` rowspan="${down}"` : ''}`;
      const text = cellLines(s.cell).map(escape).join('<br>');
      return [`<td${span} style="${style.join(';')}">${text || '&nbsp;'}</td>`];
    });
    return `<tr>${cells.join('')}</tr>`;
  });
  return `<table${bidi ? ' dir="rtl"' : ''} style="border-collapse:collapse">${rows.join('')}</table>`;
}
