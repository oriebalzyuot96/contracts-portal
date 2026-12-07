import type { RuledTable } from './pdf-docx-ruled';
import type { GridBlock, LayoutBlock } from './models/layout-block.model';
import type { DocxFrame, DocxSourceLine } from './pdf-docx.types';
import { centreOf, rightOf, columnsFrom, columnIndex, columnOfLine, fitsColumn } from './pdf-docx-layout-geometry';
import { findTable } from './pdf-docx-find-table';
import { continuesRow, ruledBetween } from './pdf-docx-cell-lines';
import { findLabelled } from './pdf-docx-find-labelled';

const COLUMN_PIECE_SHARE = 0.2;
const COLUMN_MIN_SHARE = 0.12;
const COLUMN_FILL = 0.55;

/** A step down of more than this many of the columns' usual line steps ends them: what follows is a block of its own, such as the signatures. */
const COLUMN_GAP_LINES = 2;

const MIN_STEPS = 3;

/** Fewer stacked lines per column stay a table (parties); longer stacks become section columns. */
const MIN_COLUMN_FLOW_ROWS = 4;

function isShortPartiesColumns(rows: DocxSourceLine[][], from: number, col: { starts: number[]; end: number }): boolean {
  const slice = rows.slice(from, col.end + 1);
  if (slice.length >= MIN_COLUMN_FLOW_ROWS || slice.length < 2) return false;
  if (!slice.every(row => row.length >= 2 && row.length <= 3)) return false;
  const tallies = col.starts.map((_, c) => slice.filter(row => row.some(piece => columnIndex(col.starts, piece) === c)).length);
  return tallies.length >= 2 && tallies.every(n => n === tallies[0]);
}

/** The lines grouped into rows (middles within 40 % of the smaller size), top to bottom, each row left to right. */
export function rowsOf(lines: readonly DocxSourceLine[]): DocxSourceLine[][] {
  const byTop = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: DocxSourceLine[][] = [];
  for (const line of byTop) {
    const row = rows.at(-1);
    const anchor = row?.[0];
    if (row && anchor && Math.abs(centreOf(line) - centreOf(anchor)) < Math.min(line.size, anchor.size) * 0.4)
      row.push(line);
    else rows.push([line]);
  }
  rows.forEach(row => row.sort((a, b) => a.x - b.x));
  return rows;
}

function gridOf(
  rows: DocxSourceLine[][],
  starts: number[],
  layout: GridBlock['layout'],
  frame: DocxFrame,
  rules: readonly number[] = []
): GridBlock {
  const lines = rows.flat();
  const reach = Math.max(...lines.map(rightOf));
  const columns = columnsFrom(starts, frame, reach);
  const cells = (group: DocxSourceLine[][]) =>
    columns.map((_, c) =>
      group.flat().filter(line => (layout === 'columns' ? columnOfLine(starts, line, reach) : columnIndex(starts, line)) === c)
    );
  const wraps = layout === 'table' && ruledBetween(rows, rules);
  const groups: DocxSourceLine[][][] = [];
  rows.forEach((row, r) => {
    if (wraps && r > 0 && continuesRow(rows[r - 1], row, rules)) groups[groups.length - 1].push(row);
    else groups.push([row]);
  });
  const grid = layout === 'columns' ? [cells(rows)] : groups.map(group => cells(group));
  const rtl = lines.every(line => line.dir === 'rtl');
  const spans =
    layout === 'table'
      ? groups.map(([row]) => {
          const out = columns.map(() => 1);
          for (const piece of row) {
            const at = columnIndex(starts, piece);
            const to = starts.reduce((last, start, i) => (start <= rightOf(piece) - 2 ? i : last), at);
            out[at] = to - at + 1;
            for (let c = at + 1; c <= to; c++) out[c] = 0;
          }
          return out;
        })
      : undefined;
  return { kind: 'grid', layout, rtl, columns, rows: grid, spans, lines };
}

const medianOfSteps = (steps: readonly number[]): number => [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)];

/** Rows of running text in two or more long side-by-side columns, found by the first row that has them. */
function findColumns(rows: DocxSourceLine[][], from: number, reference: number): { end: number; starts: number[] } | null {
  const first = rows[from];
  if (
    first.length < 2 ||
    !first.every(piece => piece.width >= reference * COLUMN_MIN_SHARE) ||
    !first.some(piece => piece.width >= reference * COLUMN_PIECE_SHARE)
  )
    return null;
  for (let i = 1; i < first.length; i++) if (first[i].x - rightOf(first[i - 1]) < first[i].size) return null;
  const starts = first.map(piece => piece.x);
  const bandReach = Math.max(...first.map(rightOf));
  const columnOf = (piece: DocxSourceLine): number => columnOfLine(starts, piece, bandReach);
  let end = from;
  const steps: number[] = [];
  for (let r = from + 1; r < rows.length; r++) {
    const row = rows[r];
    const previous = rows[r - 1];
    const gap = Math.min(...row.map(l => l.y)) - Math.max(...previous.map(l => l.y + l.height));
    if (gap > row[0].size * 3) break;
    const step = row[0].y - previous[0].y;
    if (steps.length >= MIN_STEPS && step > COLUMN_GAP_LINES * medianOfSteps(steps)) break;
    steps.push(step);
    if (!row.every(piece => fitsColumn(starts, columnOf(piece), piece))) break;
    end = r;
  }
  const slice = rows.slice(from, end + 1).flat();
  const filled = starts.map((_, c) => slice.filter(line => columnOf(line) === c).length);
  if (!filled.every(count => count >= 2)) return null;
  const reach = Math.max(...slice.map(rightOf));
  const ratios = slice.map(line => {
    const c = columnOf(line);
    return line.width / ((starts[c + 1] ?? reach) - starts[c]);
  });
  const median = [...ratios].sort((a, b) => a - b)[Math.floor(ratios.length / 2)];
  const flowing = end - from + 1 >= MIN_COLUMN_FLOW_ROWS && filled.every(count => count >= MIN_COLUMN_FLOW_ROWS);
  return median >= COLUMN_FILL || (flowing && median >= 0.28) ? { end, starts } : null;
}

/** The page's lines split into stretches of running text and grids (columns, tables), in reading order. */
export function layoutBlocks(
  lines: readonly DocxSourceLine[],
  frame: DocxFrame,
  pageWidth: number,
  ruled: readonly RuledTable[] = [],
  rules: readonly number[] = []
): LayoutBlock[] {
  if (!ruled.length) return flowBlocks(lines, frame, pageWidth, rules);
  const inRuled = new Set(ruled.flatMap(table => table.lines));
  const blocks: LayoutBlock[] = [];
  let rest = lines.filter(line => !inRuled.has(line));
  for (const table of ruled) {
    const before = rest.filter(line => line.y + line.height / 2 < table.ys[0]);
    rest = rest.filter(line => !before.includes(line));
    blocks.push(...flowBlocks(before, frame, pageWidth, rules), { kind: 'ruled', table, lines: [...table.lines] });
  }
  return [...blocks, ...flowBlocks(rest, frame, pageWidth, rules)];
}

function flowBlocks(lines: readonly DocxSourceLine[], frame: DocxFrame, pageWidth: number, rules: readonly number[] = []): LayoutBlock[] {
  const reference = Math.max(frame.right - frame.left, pageWidth * 0.7);
  const rows = rowsOf(lines);
  const blocks: LayoutBlock[] = [];
  let flow: DocxSourceLine[] = [];
  const flush = () => {
    if (flow.length) blocks.push({ kind: 'flow', lines: flow });
    flow = [];
  };
  let r = 0;
  while (r < rows.length) {
    const columns = findColumns(rows, r, reference);
    const parties = columns && isShortPartiesColumns(rows, r, columns);
    const table = parties ? null : findTable(rows, r, rules);
    const found = columns ?? table;
    const layout: GridBlock['layout'] = parties || !columns ? 'table' : 'columns';
    const labelled = found ? null : findLabelled(rows, r, frame);
    if (labelled) {
      flush();
      blocks.push(labelled.grid);
      r = labelled.end + 1;
      continue;
    }
    if (!found) {
      flow.push(...rows[r]);
      r++;
      continue;
    }
    flush();
    blocks.push(gridOf(rows.slice(r, found.end + 1), found.starts, layout, frame, rules));
    r = found.end + 1;
  }
  flush();
  return blocks;
}
