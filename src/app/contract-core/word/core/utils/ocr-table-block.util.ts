import type { OcrTable } from '../../../ocr/models/ocr-table.model';
import type { OcrTableCell } from '../../../ocr/models/ocr-table-cell.model';
import { colourHex } from '../../../ocr/utils/ocr-colour.util';
import { newParagraph, type Paragraph, type Table, type TableCell } from '../../engine/model';
import { strongDirection } from '../../engine/direction';
import { newTable, setGrid } from '../../engine/table-ops';
import { make, withProp } from '../../engine/xml';

const MIN_COLUMN_TWIPS = 360;

function paragraphWith(text: string, bidi: boolean): Paragraph {
  const rightToLeft = text ? strongDirection(text) === 'rtl' || (strongDirection(text) === null && bidi) : bidi;
  const paragraph = newParagraph(rightToLeft ? withProp(null, 'pPr', 'bidi', make('bidi')) : null);
  if (text) paragraph.inlines.push({ kind: 'text', text, rPr: null, wrap: null });
  return paragraph;
}

/** A 0xRRGGBB colour as the six upper-case hex digits `w:fill` takes. */
function shadeFill(colour: number): string {
  return colourHex(colour).slice(1).toUpperCase();
}

function cellOf(text: string, bidi: boolean, span: number, merge: 'restart' | 'continue' | null, fill?: number): TableCell {
  let tcPr = withProp(null, 'tcPr', 'gridSpan', span > 1 ? make('gridSpan', { val: String(span) }) : null);
  if (merge) tcPr = withProp(tcPr, 'tcPr', 'vMerge', merge === 'restart' ? make('vMerge', { val: 'restart' }) : make('vMerge'));
  if (fill !== undefined) tcPr = withProp(tcPr, 'tcPr', 'shd', make('shd', { val: 'clear', color: 'auto', fill: shadeFill(fill) }));
  return { shell: make('tc'), tcPr, blocks: [paragraphWith(text, bidi)] };
}

/**
 * A real Word table from a recognised one: column widths follow the picture (scaled to
 * `widthTwips`), merged cells become grid spans and vertical merges, and each cell holds its text
 * as plain runs. A shaded cell keeps its background on every row it spans. The table is borderless-free: it gets the editor's ordinary single borders.
 */
export function ocrTableBlock(table: OcrTable, textOf: (cell: OcrTableCell) => string, bidi: boolean, widthTwips: number): Table {
  const rows = table.rowEdges.length - 1;
  const cols = table.colEdges.length - 1;
  const word = newTable(rows, cols, widthTwips, bidi);
  const scale = widthTwips / (table.colEdges[cols] - table.colEdges[0]);
  setGrid(
    word,
    Array.from({ length: cols }, (_, index) => {
      const c = bidi ? cols - 1 - index : index;
      return Math.max(MIN_COLUMN_TWIPS, Math.round((table.colEdges[c + 1] - table.colEdges[c]) * scale));
    })
  );
  const origin = new Map<string, OcrTableCell>();
  for (const cell of table.cells) {
    for (let r = cell.row; r < cell.row + cell.rowSpan; r++) {
      for (let c = cell.col; c < cell.col + cell.colSpan; c++) origin.set(`${r}:${c}`, cell);
    }
  }
  word.rows.forEach((row, r) => {
    const cells: TableCell[] = [];
    for (let c = 0; c < cols; ) {
      const cell = origin.get(`${r}:${c}`);
      if (!cell) {
        cells.push(cellOf('', bidi, 1, null));
        c++;
        continue;
      }
      const first = r === cell.row;
      const merge = cell.rowSpan > 1 ? (first ? 'restart' : 'continue') : null;
      cells.push(cellOf(first ? textOf(cell) : '', bidi, cell.colSpan, merge, cell.fill));
      c += cell.colSpan;
    }
    // A right-to-left table lists its cells from the right, so the picture's left column comes last.
    row.cells = bidi ? cells.reverse() : cells;
  });
  return word;
}
