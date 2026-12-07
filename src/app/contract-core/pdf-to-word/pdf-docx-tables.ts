import type {
  DocxBorder,
  DocxFrame,
  DocxParagraph,
  DocxSourceLine,
  DocxTableCell,
  DocxTableRow,
} from './pdf-docx.types';
import { CELL_SLACK, MAX_SINGLE_LINE_SLACK, SINGLE_LINE_SLACK_SHARE } from './constants';
import { lineBoxTop, linePitch } from './pdf-docx-line-metrics';
import type { GridBlock } from './models/layout-block.model';
import type { RuledTable } from './pdf-docx-ruled';

type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** A cell of a table in the grid's own terms: the rows and columns it covers, from 0, and its lines. */
export interface TableCellSpec {
  readonly r0: number;
  readonly r1: number;
  readonly c0: number;
  readonly c1: number;
  readonly lines: readonly DocxSourceLine[];
  readonly fill?: string;
  readonly borders?: { top?: DocxBorder; bottom?: DocxBorder; left?: DocxBorder; right?: DocxBorder };
}

export interface TableSpec {
  /** Column boundaries and row boundaries, from the page's left and top, in points. */
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly cells: readonly TableCellSpec[];
  readonly rtl: boolean;
  readonly header: boolean;
  readonly lines: readonly DocxSourceLine[];
}

/** Paragraphs in a fixed-height row use the PDF's line pitch, capped by the row height, so rows stay exact without extra wraps. */
function fitCellParagraphs(
  paragraphs: readonly DocxParagraph[],
  rowHeight: number,
  sourceLines: readonly DocxSourceLine[]
): DocxParagraph[] {
  const logical = Math.max(1, sourceLines.length, paragraphs.reduce((sum, p) => sum + (p.lineCount ?? 1), 0));
  let perLine = rowHeight / logical;
  if (sourceLines.length > 1) {
    const pitch = linePitch(sourceLines);
    if (pitch > 0) perLine = Math.min(perLine, Math.max(pitch, sourceLines[0].size));
  }
  return paragraphs.map(p => ({
    ...p,
    spaceBefore: 0,
    lineHeight: Math.max(p.size, perLine),
  }));
}

/** A cell whose PDF text sits on several lines is written as one paragraph per line inside the row. */
function cellParagraphs(
  cell: TableCellSpec,
  rowIndex: number,
  ys: readonly number[],
  cellFrame: DocxFrame,
  rowHeight: number,
  content: CellContent
): DocxParagraph[] {
  const sorted = [...cell.lines]
    .filter(line => {
      const mid = line.y + line.height / 2;
      return cell.r0 < cell.r1 ? mid >= ys[cell.r0] - 0.5 && mid < ys[cell.r1 + 1] + 0.5 : mid >= ys[rowIndex] - 0.5 && mid < ys[rowIndex + 1] + 0.5;
    })
    .sort((a, b) => a.y - b.y);
  const lines = sorted.length ? sorted : [...cell.lines];
  if (lines.length > 1) {
    const pitch = Math.min(rowHeight / lines.length, Math.max(linePitch(lines), Math.min(...lines.map(l => l.size))));
    return lines.map(line => {
      const [p] = content([line], cellFrame).map(w => widened(w, [line], cellFrame));
      const lineHeight = Math.max(line.size, Math.min(pitch, line.height > 0 ? line.height * 1.15 : pitch));
      return { ...p, spaceBefore: 0, lineHeight, lineCount: 1, top: lineBoxTop(line, lineHeight) };
    });
  }
  return fitCellParagraphs(
    content(lines, cellFrame).map(p => widened(p, lines, cellFrame)),
    rowHeight,
    lines
  );
}

/** How far a cell's paragraph may run past the cell's trailing edge: a little for wrapped text, more for a single line. */
function slackOf(lines: readonly DocxSourceLine[]): number {
  if (lines.length !== 1) return CELL_SLACK;
  return Math.min(MAX_SINGLE_LINE_SLACK, Math.max(CELL_SLACK, lines[0].width * SINGLE_LINE_SLACK_SHARE));
}

/** How far short of the cell's trailing edge its longest line ends: where the PDF wrapped the cell's text. */
function wrapGap(lines: readonly DocxSourceLine[], frame: DocxFrame, dir: 'ltr' | 'rtl'): number {
  if (lines.length < 2) return 0;
  return Math.max(0, dir === 'rtl' ? Math.min(...lines.map(line => line.x)) - frame.left : frame.right - Math.max(...lines.map(line => line.x + line.width)));
}

/**
 * A cell's paragraph may run past the cell's trailing edge, so text that fills a cell exactly is not
 * wrapped by a rounding difference. Text the PDF wrapped inside the cell wraps where the PDF wrapped
 * it: the column runs on to the next column's text, and lines let out that far would join into one.
 */
const widened = (p: DocxParagraph, lines: readonly DocxSourceLine[], frame: DocxFrame): DocxParagraph =>
  p.table
    ? p
    : { ...p, rightIndent: Math.max(p.rightIndent ?? 0, wrapGap(lines, frame, p.dir)) - slackOf(lines) - overflowOf(lines, frame, p.dir) };

/** How far the cell's lines run past the cell on the side its text ends at: a line that crosses cell borders in the PDF keeps its length. */
function overflowOf(lines: readonly DocxSourceLine[], frame: DocxFrame, dir: 'ltr' | 'rtl'): number {
  return Math.max(0, ...lines.map(line => (dir === 'rtl' ? frame.left - line.x : line.x + line.width - frame.right)));
}

export type CellContent = (lines: readonly DocxSourceLine[], frame: DocxFrame) => DocxParagraph[];

/** The spec of a table found from the alignment of its text. */
export function specOfGrid(grid: GridBlock): TableSpec {
  const rowTops = grid.rows.map(row => Math.min(...row.flat().map(l => l.y)));
  const bottom = Math.max(...grid.rows.flat(2).map(l => l.y + l.height));
  const cells: TableCellSpec[] = [];
  grid.rows.forEach((row, r) =>
    row.forEach((lines, c) => {
      const span = grid.spans?.[r]?.[c] ?? 1;
      if (span > 0) cells.push({ r0: r, r1: r, c0: c, c1: c + span - 1, lines });
    })
  );
  return {
    xs: [...grid.columns.map(column => column.left), grid.columns[grid.columns.length - 1].right],
    ys: [...rowTops, bottom],
    cells,
    rtl: grid.rtl,
    header: false,
    lines: grid.lines,
  };
}

export function specOfRuled(table: RuledTable, rtl: boolean): TableSpec {
  return { xs: table.xs, ys: table.ys, cells: table.cells, rtl, header: table.header, lines: table.lines };
}

/** A table block: the paragraph carrying the table's place on the page, its rows of cells with their paragraphs. */
export function tableParagraph(spec: TableSpec, frame: DocxFrame, content: CellContent): Writable<DocxParagraph> {
  const { xs, ys, rtl } = spec;
  const columns = xs.length - 1;
  const widths = Array.from({ length: columns }, (_, c) => xs[c + 1] - xs[c]);
  const textSize = spec.lines.length ? Math.min(...spec.lines.map(l => l.size)) : 11;
  /** An empty cell's paragraph is one exact-height line filling the row, so the row does not grow. */
  const emptyCell = (height: number): DocxParagraph => {
    const size = Math.min(2, Math.max(1, height));
    return { text: '', size, dir: 'ltr', bold: false, center: false, spaceBefore: 0, pageBreakBefore: false, runs: [], lineHeight: height, lineCount: 1 };
  };
  const rows: DocxTableRow[] = ys.slice(0, -1).map((top, r) => {
    const height = ys[r + 1] - top;
    const covering = spec.cells.filter(cell => cell.r0 <= r && cell.r1 >= r).sort((a, b) => a.c0 - b.c0);
    const ordered = rtl ? [...covering].reverse() : covering;
    const cells = ordered.map((cell): DocxTableCell => {
      const span = cell.c1 - cell.c0 + 1;
      const merged = cell.r1 > cell.r0;
      const base = {
        span: span > 1 ? span : undefined,
        fill: cell.fill,
        borders: merged && cell.borders ? { ...cell.borders, top: r === cell.r0 ? cell.borders.top : undefined, bottom: r === cell.r1 ? cell.borders.bottom : undefined } : cell.borders,
      };
      if (merged && r > cell.r0) return { ...base, paragraphs: [emptyCell(height)], vMerge: 'continue' };
      const cellFrame: DocxFrame = { left: xs[cell.c0], right: xs[cell.c1 + 1], top: ys[cell.r0], bottom: ys[cell.r1 + 1] };
      const inner = cellParagraphs(cell, r, ys, cellFrame, height, content);
      return { ...base, paragraphs: inner.length ? inner : [emptyCell(height)], vMerge: merged ? 'restart' : undefined };
    });
    return { height, cells, header: spec.header && r === 0 };
  });
  const first = spec.lines[0];
  const indent = rtl ? frame.right - xs[columns] : xs[0] - frame.left;
  return {
    text: spec.lines.map(l => l.text).join(' '),
    size: textSize,
    dir: first?.dir ?? (rtl ? 'rtl' : 'ltr'),
    bold: false,
    center: false,
    spaceBefore: 0,
    pageBreakBefore: false,
    top: ys[0],
    lineHeight: ys[ys.length - 1] - ys[0],
    lineCount: 1,
    table: { rtl, widths: rtl ? [...widths].reverse() : widths, indent: Math.max(0, indent), rows },
  };
}
