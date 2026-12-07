import { paragraphXml } from './pdf-docx-xml';
import type { DocxParagraph, DocxTable } from './pdf-docx.types';

/** Word needs a paragraph after a table that ends a section; this one takes no room and carries the section's properties. */
export const tableEnd = (section: string): string =>
  `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>${section}</w:pPr></w:p>`;

const twips = (points: number): number => Math.round(points * 20);

/**
 * Ends a column. A break at the end of a paragraph would leave the paragraph's mark on a line of its
 * own at the top of the next column (Word and the editor both do this), so the break gets a paragraph
 * one point high; the next column's first paragraph gives that point back.
 */
const COLUMN_BREAK = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr><w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:br w:type="column"/></w:r></w:p>';

const COLUMN_BREAK_HEIGHT = 1;

/**
 * The w:cols of a section that holds the table's columns, in the order the table writes its cells,
 * which is reading order. Each column is as wide as its cell and the columns touch, as the cells did:
 * the paragraphs' indents already hold the space between the columns of text. The first column takes
 * the table's indent.
 */
export function colsXml(table: DocxTable): string {
  const widths = [...table.widths];
  if (widths.length) widths[0] += table.indent;
  const cols = widths.map(width => `<w:col w:w="${twips(width)}" w:space="0"/>`).join('');
  return `<w:cols w:num="${widths.length}" w:space="0" w:equalWidth="0">${cols}</w:cols>`;
}

/**
 * The columns of a page's running text as the paragraphs of a section of Word columns, in reading
 * order: a column break after each column but the last, and the section on the last paragraph.
 */
export function columnsXml(p: DocxParagraph, leading: string, section: string): string {
  const table = p.table as DocxTable;
  const cells = table.rows[0]?.cells ?? [];
  const out: string[] = [];
  cells.forEach((cell, c) => {
    const lastColumn = c === cells.length - 1;
    const above = Math.max(0, p.spaceBefore - COLUMN_BREAK_HEIGHT) - (c > 0 ? COLUMN_BREAK_HEIGHT : 0);
    const paragraphs = cell.paragraphs.map((q, i) => {
      const placed = i === 0 ? { ...q, spaceBefore: Math.max(0, q.spaceBefore + above) } : q;
      return c === 0 && table.indent && !q.table ? { ...placed, indent: (q.indent ?? 0) + table.indent } : placed;
    });
    paragraphs.forEach((q, i) => {
      const end = i === paragraphs.length - 1;
      out.push(paragraphXml(q, c === 0 && i === 0 ? leading : '', end && lastColumn && !q.table ? section : ''));
      if (end && lastColumn && q.table) out.push(tableEnd(section));
    });
    if (!lastColumn) out.push(COLUMN_BREAK);
  });
  return out.join('');
}
