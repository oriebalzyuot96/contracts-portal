import type { GridBlock } from './models/layout-block.model';
import type { DocxFrame, DocxSourceLine } from './pdf-docx.types';
import { LAST_COLUMN_SLACK, centreOf, rightOf } from './pdf-docx-layout-geometry';

const NARROW_PIECE = 0.45;
const CHANNEL = 1.5;
const LABEL_REACH = 1.5;
const MIN_LABELS = 3;
const MIN_STRETCH_LINES = 6;

/**
 * Rows of a table whose cells have several lines, found from its columns rather than its rows (the
 * stream-table idea of Camelot and pdf2docx: columns are the gaps no line crosses, a wrapped cell stays
 * in one row). The narrowest column holds the labels, one per row; every other line belongs to the
 * label nearest to it down the page, so a label centred in a tall cell still gets its lines. The
 * stretch must start at its first label's row; lines that no label reaches end it.
 */
export function findLabelled(rows: DocxSourceLine[][], from: number, frame: DocxFrame): { end: number; grid: GridBlock } | null {
  const width = frame.right - frame.left;
  let end = from;
  for (let r = from; r < rows.length; r++) {
    const row = rows[r];
    if (r > from) {
      const gap = Math.min(...row.map(l => l.y)) - Math.max(...rows[r - 1].map(l => l.y + l.height));
      if (gap > row[0].size * 2) break;
    }
    if (row.some(piece => piece.width > width * NARROW_PIECE)) break;
    end = r;
  }
  const lines = rows.slice(from, end + 1).flat();
  if (lines.length < MIN_STRETCH_LINES) return null;
  const size = Math.max(...lines.map(l => l.size));
  const byX = [...lines].sort((a, b) => a.x - b.x);
  const clusters: { left: number; right: number; lines: DocxSourceLine[] }[] = [];
  for (const line of byX) {
    const last = clusters.at(-1);
    if (last && line.x < last.right + size * CHANNEL) {
      last.right = Math.max(last.right, rightOf(line));
      last.lines.push(line);
    } else clusters.push({ left: line.x, right: rightOf(line), lines: [line] });
  }
  if (clusters.length < 2 || clusters.length > 3 || clusters.some(c => c.lines.length < MIN_LABELS)) return null;
  const labels = [...clusters].sort((a, b) => a.right - a.left - (b.right - b.left))[0];
  const others = clusters.filter(c => c !== labels);
  const labelRows = [...labels.lines].sort((a, b) => centreOf(a) - centreOf(b));
  if (labelRows.length < MIN_LABELS) return null;
  const owner = (line: DocxSourceLine): number => {
    let best = -1;
    let distance = Infinity;
    labelRows.forEach((label, i) => {
      const d = Math.abs(centreOf(line) - centreOf(label));
      if (d < distance) {
        distance = d;
        best = i;
      }
    });
    return distance <= line.size * LABEL_REACH * Math.max(1, 1 + Math.floor(rows.slice(from, end + 1).flat().length / 40)) ? best : -1;
  };
  const assigned = new Map<DocxSourceLine, number>();
  for (const cluster of others) for (const line of cluster.lines) assigned.set(line, owner(line));
  const members = (cluster: (typeof clusters)[number], row: number) =>
    cluster.lines.filter(line => assigned.get(line) === row).sort((a, b) => a.y - b.y || a.x - b.x);
  const taken = (line: DocxSourceLine) => labels.lines.includes(line) || (assigned.get(line) ?? -1) >= 0;
  const firstRow = rows.slice(from, end + 1).findIndex(row => row.some(taken));
  let lastRow = -1;
  rows.slice(from, end + 1).forEach((row, i) => {
    if (row.some(taken)) lastRow = i;
  });
  if (firstRow !== 0 || lastRow < 0) return null;
  const inside = rows.slice(from, from + lastRow + 1).flat();
  if (inside.some(line => !taken(line))) return null;
  for (let i = 0; i < labelRows.length; i++) if (others.some(c => !members(c, i).length && others.length === 1)) return null;
  const ordered = [...clusters].sort((a, b) => a.left - b.left);
  const rtl = inside.every(line => line.dir === 'rtl');
  const grid: DocxSourceLine[][][] = labelRows.map((label, i) =>
    ordered.map(cluster => (cluster === labels ? [label] : members(cluster, i)))
  );
  const columns = ordered.map((cluster, i) => ({ left: cluster.left, right: i + 1 < ordered.length ? ordered[i + 1].left : Math.max(frame.right, cluster.right + LAST_COLUMN_SLACK) }));
  return {
    end: from + lastRow,
    grid: { kind: 'grid', layout: 'table', rtl, columns, rows: grid, spans: grid.map(() => ordered.map(() => 1)), lines: inside },
  };
}
