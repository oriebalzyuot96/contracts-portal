import type { OcrTableCell } from '../models/ocr-table-cell.model';

/** Union-find with path halving and union by size: nearly constant time per operation. */
class CellGroups {
  private readonly parent: Int32Array;
  private readonly size: Int32Array;

  constructor(count: number) {
    this.parent = Int32Array.from({ length: count }, (_, index) => index);
    this.size = new Int32Array(count).fill(1);
  }

  find(item: number): number {
    let node = item;
    while (this.parent[node] !== node) {
      this.parent[node] = this.parent[this.parent[node]];
      node = this.parent[node];
    }
    return node;
  }

  join(a: number, b: number): void {
    let rootA = this.find(a);
    let rootB = this.find(b);
    if (rootA === rootB) return;
    if (this.size[rootA] < this.size[rootB]) [rootA, rootB] = [rootB, rootA];
    this.parent[rootB] = rootA;
    this.size[rootA] += this.size[rootB];
  }
}

/**
 * Builds the cells between the rules. `leftEdgeDrawn(row, col)` says whether the rule between
 * cell (row, col - 1) and (row, col) exists; `topEdgeDrawn(row, col)` the same between (row - 1, col)
 * and (row, col). A missing rule merges the two cells. A merged group that is not a rectangle is
 * split back into single cells.
 */
export function buildCells(
  rowEdges: readonly number[],
  colEdges: readonly number[],
  leftEdgeDrawn: (row: number, col: number) => boolean,
  topEdgeDrawn: (row: number, col: number) => boolean
): OcrTableCell[] {
  const rows = rowEdges.length - 1;
  const cols = colEdges.length - 1;
  const groups = new CellGroups(rows * cols);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (col > 0 && !leftEdgeDrawn(row, col)) groups.join(row * cols + col, row * cols + col - 1);
      if (row > 0 && !topEdgeDrawn(row, col)) groups.join(row * cols + col, (row - 1) * cols + col);
    }
  }
  const bounds = new Map<number, { r0: number; r1: number; c0: number; c1: number; count: number }>();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const root = groups.find(row * cols + col);
      const entry = bounds.get(root);
      if (entry) {
        entry.r0 = Math.min(entry.r0, row);
        entry.r1 = Math.max(entry.r1, row);
        entry.c0 = Math.min(entry.c0, col);
        entry.c1 = Math.max(entry.c1, col);
        entry.count++;
      } else bounds.set(root, { r0: row, r1: row, c0: col, c1: col, count: 1 });
    }
  }
  const cells: OcrTableCell[] = [];
  const cellAt = (r0: number, r1: number, c0: number, c1: number): OcrTableCell => ({
    row: r0,
    col: c0,
    rowSpan: r1 - r0 + 1,
    colSpan: c1 - c0 + 1,
    box: { x: colEdges[c0], y: rowEdges[r0], width: colEdges[c1 + 1] - colEdges[c0], height: rowEdges[r1 + 1] - rowEdges[r0] },
  });
  for (const entry of bounds.values()) {
    const area = (entry.r1 - entry.r0 + 1) * (entry.c1 - entry.c0 + 1);
    if (area === entry.count) cells.push(cellAt(entry.r0, entry.r1, entry.c0, entry.c1));
    else {
      for (let row = entry.r0; row <= entry.r1; row++) {
        for (let col = entry.c0; col <= entry.c1; col++) {
          if (groups.find(row * cols + col) === groups.find(entry.r0 * cols + entry.c0)) cells.push(cellAt(row, row, col, col));
        }
      }
    }
  }
  return cells.sort((a, b) => a.row - b.row || a.col - b.col);
}
