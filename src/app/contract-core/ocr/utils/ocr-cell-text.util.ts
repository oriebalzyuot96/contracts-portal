import { MIN_CELL_OVERLAP } from '../constants/ocr-table.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrTable } from '../models/ocr-table.model';
import type { OcrWord } from '../models/ocr-word.model';

function overlapArea(a: OcrBox, b: OcrBox): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Index range [first, last] of the bands between `edges` that the span [from, to] touches, found by binary search. */
function bandsTouched(edges: readonly number[], from: number, to: number): [number, number] {
  const bands = edges.length - 1;
  const find = (value: number) => {
    let low = 0;
    let high = bands - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (edges[mid] <= value) low = mid;
      else high = mid - 1;
    }
    return low;
  };
  return [Math.max(0, find(from)), Math.min(bands - 1, find(to))];
}

/**
 * Puts each recognised word in the cell it overlaps most (a word that spills over a rule still goes
 * to one cell), and joins a cell's words top to bottom, each row of words from the start side of the
 * script. A line counts as used when any of its words found a cell. Cost: O(words log cells).
 */
export function cellTexts(
  table: OcrTable,
  lines: readonly OcrLine[],
  rightToLeft = false
): { text: Map<string, string>; used: Set<OcrLine> } {
  const owner = new Map<string, string>();
  for (const cell of table.cells) {
    for (let r = cell.row; r < cell.row + cell.rowSpan; r++) {
      for (let c = cell.col; c < cell.col + cell.colSpan; c++) owner.set(`${r}:${c}`, `${cell.row}:${cell.col}`);
    }
  }
  const cellBox = new Map(table.cells.map(cell => [`${cell.row}:${cell.col}`, cell.box]));
  const placed = new Map<string, OcrWord[]>();
  const used = new Set<OcrLine>();
  for (const line of lines) {
    const words: readonly OcrWord[] = line.words.length
      ? line.words
      : [{ text: line.text, box: line.box, confidence: line.confidence, direction: line.direction }];
    for (const word of words) {
      const [r0, r1] = bandsTouched(table.rowEdges, word.box.y, word.box.y + word.box.height);
      const [c0, c1] = bandsTouched(table.colEdges, word.box.x, word.box.x + word.box.width);
      let best = '';
      let bestArea = 0;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const key = owner.get(`${r}:${c}`);
          const box = key ? cellBox.get(key) : undefined;
          const area = box ? overlapArea(word.box, box) : 0;
          if (key && area > bestArea) {
            best = key;
            bestArea = area;
          }
        }
      }
      if (best && bestArea >= word.box.width * word.box.height * MIN_CELL_OVERLAP) {
        placed.set(best, [...(placed.get(best) ?? []), word]);
        used.add(line);
      }
    }
  }
  const text = new Map<string, string>();
  placed.forEach((words, key) => {
    const rows: OcrWord[][] = [];
    for (const word of words.slice().sort((a, b) => a.box.y + a.box.height / 2 - (b.box.y + b.box.height / 2))) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(word.box.y + word.box.height / 2 - (row[0].box.y + row[0].box.height / 2)) <= word.box.height / 2) row.push(word);
      else rows.push([word]);
    }
    text.set(
      key,
      rows
        .map(row => row.sort((a, b) => (rightToLeft ? b.box.x - a.box.x : a.box.x - b.box.x)).map(word => word.text).join(' '))
        .join(' ')
    );
  });
  return { text, used };
}
