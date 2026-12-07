import type { DocxSourceLine } from './pdf-docx.types';
import { rightOf, isBareMarker, columnForPiece, spanOf, spansWholeColumns } from './pdf-docx-layout-geometry';
import { continuesRow, cutAtColumns, ruledBetween } from './pdf-docx-cell-lines';

function isCandidateRow(row: DocxSourceLine[]): boolean {
  if (row.length < 2 || isBareMarker(row[0])) return false;
  for (let i = 1; i < row.length; i++) if (row[i].x - rightOf(row[i - 1]) < row[i].size * 0.8) return false;
  return true;
}

const START_CLUSTER = 6;
const SPANNING_SHARE = 0.6;
const SPANNING_RATIO = 2;

/** The stretch of rows after `from` that can belong to a table: rows of pieces, and the wide pieces between them. */
function tableRows(rows: DocxSourceLine[][], from: number): { end: number; candidates: DocxSourceLine[][] } {
  let lastCandidate = from;
  for (let r = from + 1; r < rows.length; r++) {
    const row = rows[r];
    const previous = rows[r - 1];
    const gap = Math.min(...row.map(l => l.y)) - Math.max(...previous.map(l => l.y + l.height));
    if (gap > row[0].size * 2) break;
    if (isCandidateRow(row)) lastCandidate = r;
    else if (row.length !== 1 || isBareMarker(row[0])) break;
  }
  return { end: lastCandidate, candidates: rows.slice(from, lastCandidate + 1).filter(isCandidateRow) };
}

/** Column starts that two or more rows share, plus those of the first row. */
function sharedStarts(candidates: DocxSourceLine[][]): number[] {
  const buckets = new Map<number, { x: number; rows: Set<number> }[]>();
  const near = (x: number): { x: number; rows: Set<number> }[] => {
    const key = Math.floor(x / START_CLUSTER);
    return [...(buckets.get(key - 1) ?? []), ...(buckets.get(key) ?? []), ...(buckets.get(key + 1) ?? [])];
  };
  candidates.forEach((row, index) => {
    for (const piece of row) {
      let cluster = near(piece.x).find(c => Math.abs(c.x - piece.x) <= START_CLUSTER);
      if (!cluster) {
        cluster = { x: piece.x, rows: new Set() };
        const key = Math.floor(piece.x / START_CLUSTER);
        const list = buckets.get(key);
        if (list) list.push(cluster);
        else buckets.set(key, [cluster]);
      }
      cluster.rows.add(index);
    }
  });
  const clusters = [...buckets.values()].flat();
  return clusters
    .filter(c => c.rows.size >= 2 || c.rows.has(0))
    .map(c => c.x)
    .sort((a, b) => a - b);
}

/**
 * Rows of two or more short cells in the same columns; a row may lack cells or have a cell that
 * spans several. In a table that rules its rows off, a line a cell wraps onto stays in the table.
 * A row that arrived as one line is cut into its cells in `rows`.
 */
export function findTable(rows: DocxSourceLine[][], from: number, rules: readonly number[] = []): { end: number; starts: number[] } | null {
  if (!isCandidateRow(rows[from])) return null;
  const found = tableRows(rows, from);
  const candidates = found.candidates;
  const wraps = ruledBetween(rows.slice(from, found.end + 1), rules);
  const wrapped = (r: number): boolean => wraps && r > from && continuesRow(rows[r - 1], rows[r], rules);
  const starts = sharedStarts(candidates);
  const columnReach = Math.max(...candidates.flat().map(rightOf), starts[starts.length - 1] ?? 0);
  // A row whose first cell ends close to the second is no row by its gaps alone, but one whose every piece sits in a distinct column belongs to the table.
  const aligned = (row: DocxSourceLine[]): boolean => {
    if (row.length < 2) return false;
    const cols = row.map(piece => columnForPiece(starts, piece, columnReach));
    return cols.every(c => c >= 0) && new Set(cols).size === row.length;
  };
  const isRow = (row: DocxSourceLine[]): boolean => isCandidateRow(row) || aligned(row);
  const near = (r: number): boolean => Math.min(...rows[r].map(l => l.y)) - Math.max(...rows[r - 1].map(l => l.y + l.height)) <= rows[r][0].size * 2;
  for (let r = from + 1; r <= found.end; r++) {
    const cut = rows[r].flatMap(piece => cutAtColumns(piece, starts, START_CLUSTER));
    if (cut.length > rows[r].length && aligned(cut)) rows[r] = cut;
  }
  let reach = found.end;
  for (let next = reach + 1; next < rows.length && near(next); next++) {
    const cut = rows[next].flatMap(piece => cutAtColumns(piece, starts, START_CLUSTER));
    if (cut.length > rows[next].length && aligned(cut)) rows[next] = cut;
    if (!aligned(rows[next]) && !(rows[next].length === 1 && wrapped(next))) break;
    reach = next;
  }
  if (reach <= from) return null;
  const width = Math.max(...candidates.flat().map(rightOf)) - starts[0];
  let end = from;
  for (let r = from; r <= reach; r++) {
    const row = rows[r];
    const mapped = row.map(piece => columnForPiece(starts, piece, columnReach));
    if (new Set(mapped).size !== row.length || mapped.includes(-1)) break;
    if (isRow(row)) {
      const fits = row.every(
        (piece, i) => rightOf(piece) <= (starts[mapped[i] + 1] ?? Infinity) + 0.5 || spansWholeColumns(starts, mapped[i], piece)
      );
      if (!fits) break;
    } else if (!wrapped(r) && rightOf(row[0]) - row[0].x < width * SPANNING_SHARE) break;
    end = r;
  }
  while (end > from && !isRow(rows[end]) && !wrapped(end)) end--;
  const stretch = rows.slice(from, end + 1);
  const spanning = stretch.filter((row, i) => !isRow(row) && !wrapped(from + i)).length;
  if (spanning * SPANNING_RATIO > stretch.length - spanning) return null;
  if (end - from >= 2) {
    const shape = (r: number) =>
      rows[r].map(piece => `${columnForPiece(starts, piece, columnReach)}:${spanOf(starts, piece, columnReach)}`).join();
    const spans = rows[from].some(piece => spanOf(starts, piece, columnReach) > 1);
    const pieces = (r: number) => rows[r].filter(piece => columnForPiece(starts, piece, columnReach) >= 0).length;
    const bodyStable = shape(from + 1) === shape(from + 2) || (end - from >= 3 && shape(from + 1) === shape(from + 3));
    if (shape(from) !== shape(from + 1) && bodyStable && (spans || pieces(from) < pieces(from + 1))) {
      const body = rows.slice(from + 1, end + 1).filter(row => isRow(row));
      const bodyStarts = sharedStarts(body.length ? body : rows.slice(from + 1, end + 1));
      const onBody = rows[from].every(piece => bodyStarts.some(start => Math.abs(piece.x - start) <= START_CLUSTER));
      // A first row that only lacks a cell still belongs to this table. A row on different columns is its own table.
      if (!onBody) return { end: from, starts: rows[from].map(piece => piece.x) };
    }
  }
  return end > from ? { end, starts } : null;
}
