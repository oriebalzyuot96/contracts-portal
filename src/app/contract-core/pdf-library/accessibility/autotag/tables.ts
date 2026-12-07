/**
 * Tables found on a page: from drawn rules (a grid of horizontal and vertical lines, or
 * horizontal rules with columns from the text) and, without rules, from lines whose pieces line up
 * in the same columns row after row. The first row is the header row (bold or not).
 */
import type { Rect } from '../../page';
import type { TextLine } from '../../types/content-text.types';
import type { PageScan, Rule } from '../../types/accessibility-autotag.types';
import type { FoundTable, LineSegment, PlacedWord, TableCell } from '../../types/accessibility-analysis.types';
import { toView } from './page-scan';
import { BOLD_FONT } from '../../constants/accessibility.constants';

const CLUSTER = 2;
const TOUCH = 3;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

export function lineSize(scan: PageScan, line: TextLine): number {
  return median(line.charGlyphs.filter(g => g >= 0).map(g => scan.store.size(g))) || 10;
}

/** Positions closer than {@link CLUSTER} merged into one. */
function cluster(values: number[]): number[] {
  const out: number[] = [];
  for (const v of values.slice().sort((a, b) => a - b)) {
    if (out.length && v - out[out.length - 1] <= CLUSTER) continue;
    out.push(v);
  }
  return out;
}

const touches = (a: Rule, b: Rule) => {
  if (a.horizontal === b.horizontal)
    return Math.abs(a.at - b.at) <= TOUCH && a.from <= b.to + TOUCH && b.from <= a.to + TOUCH;
  const [h, v] = a.horizontal ? [a, b] : [b, a];
  return (
    v.at >= h.from - TOUCH && v.at <= h.to + TOUCH && h.at >= v.from - TOUCH && h.at <= v.to + TOUCH
  );
};

/** Rules that touch one another, as groups. */
export function ruleGroups(rules: readonly Rule[]): Rule[][] {
  const parent = rules.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const limit = Math.min(rules.length, 2000);
  for (let i = 0; i < limit; i++)
    for (let j = i + 1; j < limit; j++) if (touches(rules[i], rules[j])) parent[find(i)] = find(j);
  const groups = new Map<number, Rule[]>();
  for (let i = 0; i < limit; i++) {
    const root = find(i);
    let group = groups.get(root);
    if (!group) groups.set(root, (group = []));
    group.push(rules[i]);
  }
  return [...groups.values()];
}

/** The words of the given page lines, with their boxes on the displayed page. */
export function placedWords(scan: PageScan, lines: Iterable<number>): PlacedWord[] {
  const out: PlacedWord[] = [];
  for (const line of lines)
    scan.lines[line].words.forEach((word, index) =>
      out.push({ line, index, word, box: toView(scan, word.bbox) })
    );
  return out;
}

/** A line's words grouped where the gap between them is as wide as a column gutter. */
export function lineSegments(scan: PageScan, line: number): LineSegment[] {
  const size = lineSize(scan, scan.lines[line]);
  const words = placedWords(scan, [line]).sort((a, b) => a.box.x - b.box.x);
  const out: LineSegment[] = [];
  for (const word of words) {
    const last = out[out.length - 1];
    if (last && word.box.x - last.x1 <= Math.max(1.2 * size, 8)) {
      last.words.push(word);
      (last as { x1: number }).x1 = Math.max(last.x1, word.box.x + word.box.width);
    } else out.push({ x0: word.box.x, x1: word.box.x + word.box.width, words: [word] });
  }
  return out;
}

function cellOf(words: PlacedWord[]): TableCell {
  const sorted = words.slice().sort((a, b) => a.line - b.line || a.index - b.index);
  return {
    glyphs: sorted.flatMap(w => [...w.word.glyphs]),
    text: sorted.map(w => w.word.text).join(' '),
  };
}

function boldShare(scan: PageScan, cells: readonly TableCell[]): number {
  let bold = 0;
  let total = 0;
  for (const cell of cells)
    for (const g of cell.glyphs) {
      total++;
      if (BOLD_FONT.test(scan.store.fonts[g])) bold++;
    }
  return total ? bold / total : 0;
}

function finish(
  scan: PageScan,
  rows: TableCell[][],
  columns: number,
  ruled: boolean,
  box: Rect,
  lines: Set<number>
): FoundTable | null {
  const filled = rows.filter(r => r.some(c => c.glyphs.length));
  const used = new Set<number>();
  rows.forEach(r => r.forEach((c, k) => c.glyphs.length && used.add(k)));
  if (filled.length < 2 || used.size < 2) return null;
  return { rows: filled, columns, ruled, boldHeader: boldShare(scan, filled[0]) > 0.5, box, lines };
}

/** Column bounds from the gaps in the x projection of some words. */
function columnsFromWords(words: readonly PlacedWord[], gap: number): number[] {
  const spans = words.map(w => [w.box.x, w.box.x + w.box.width]).sort((a, b) => a[0] - b[0]);
  const cuts: number[] = [];
  let reach = spans.length ? spans[0][1] : 0;
  for (let k = 1; k < spans.length; k++) {
    if (spans[k][0] - reach >= gap) cuts.push((reach + spans[k][0]) / 2);
    reach = Math.max(reach, spans[k][1]);
  }
  return cuts;
}

function gridTable(scan: PageScan, group: Rule[], free: Set<number>): FoundTable | null {
  const ys = cluster(group.filter(r => r.horizontal).map(r => r.at));
  const xs = cluster(group.filter(r => !r.horizontal).map(r => r.at));
  if (ys.length < 3) return null;
  const minX = Math.min(...group.map(r => (r.horizontal ? r.from : r.at)));
  const maxX = Math.max(...group.map(r => (r.horizontal ? r.to : r.at)));
  const box = { x: minX, y: ys[0], width: maxX - minX, height: ys[ys.length - 1] - ys[0] };
  const inside = [...free].filter(i => {
    const b = toView(scan, scan.lines[i].bbox);
    const cy = b.y + b.height / 2;
    return (
      cy > box.y && cy < box.y + box.height && b.x >= minX - TOUCH && b.x + b.width <= maxX + TOUCH
    );
  });
  if (!inside.length) return null;
  const words = placedWords(scan, inside);
  const size = median(inside.map(i => lineSize(scan, scan.lines[i])));
  const cuts = xs.length >= 3 ? xs.slice(1, -1) : columnsFromWords(words, Math.max(1.2 * size, 8));
  const columns = cuts.length + 1;
  if (columns < 2) return null;
  const grid: PlacedWord[][][] = ys.slice(1).map(() => Array.from({ length: columns }, () => []));
  for (const word of words) {
    const cy = word.box.y + word.box.height / 2;
    const cx = word.box.x + word.box.width / 2;
    const row = ys.findIndex((y, k) => k > 0 && cy < y) - 1;
    if (row < 0) continue;
    let col = 0;
    while (col < cuts.length && cx > cuts[col]) col++;
    grid[row][col].push(word);
  }
  const rtl = words.filter(w => /[֐-ࣿ]/.test(w.word.text)).length * 2 > words.length;
  const rows = grid.map(r => (rtl ? r.slice().reverse() : r).map(cellOf));
  return finish(scan, rows, columns, true, box, new Set(inside));
}

function aligned(a: LineSegment, b: LineSegment, tolerance: number): boolean {
  return (
    Math.abs(a.x0 - b.x0) <= tolerance ||
    Math.abs(a.x1 - b.x1) <= tolerance ||
    Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) <= tolerance
  );
}

function alignedTables(scan: PageScan, free: Set<number>): FoundTable[] {
  const order = [...free]
    .map(i => ({ i, box: toView(scan, scan.lines[i].bbox), size: lineSize(scan, scan.lines[i]) }))
    .filter(l => Math.abs(scan.lines[l.i].angle) < 1)
    .sort((a, b) => a.box.y - b.box.y);
  const segments = new Map(order.map(l => [l.i, lineSegments(scan, l.i)]));
  const tables: FoundTable[] = [];
  let start = 0;
  while (start < order.length) {
    const first = segments.get(order[start].i)!;
    let end = start + 1;
    if (first.length >= 2) {
      const tolerance = Math.max(order[start].size, 6);
      while (end < order.length) {
        const next = segments.get(order[end].i)!;
        const gap = order[end].box.y - order[end - 1].box.y;
        if (
          next.length !== first.length ||
          gap > 2.4 * order[end].size ||
          !next.every((s, k) => aligned(s, first[k], tolerance))
        )
          break;
        end++;
      }
    }
    const rowCount = end - start;
    const k = first.length;
    const rows = order.slice(start, end).map(l => segments.get(l.i)!);
    const widest = Math.max(...rows.flat().map(s => s.x1 - s.x0));
    const wordsPerCell = rows.flat().reduce((n, s) => n + s.words.length, 0) / (rowCount * k || 1);
    const isTable =
      k >= 2 &&
      ((k >= 3 && rowCount >= 2 && wordsPerCell <= 6) ||
        (rowCount >= 3 && wordsPerCell <= 3 && widest < 0.35 * scan.width));
    if (isTable) {
      const rtl = rows
        .flat()
        .flatMap(s => s.words)
        .filter(w => /[֐-ࣿ]/.test(w.word.text)).length;
      const total = rows.flat().reduce((n, s) => n + s.words.length, 0);
      const cells = rows.map(r =>
        (rtl * 2 > total ? r.slice().reverse() : r).map(s => cellOf(s.words))
      );
      const boxes = order.slice(start, end).map(l => l.box);
      const x = Math.min(...boxes.map(b => b.x));
      const y = boxes[0].y;
      const right = Math.max(...boxes.map(b => b.x + b.width));
      const bottom = Math.max(...boxes.map(b => b.y + b.height));
      const found = finish(
        scan,
        cells,
        k,
        false,
        { x, y, width: right - x, height: bottom - y },
        new Set(order.slice(start, end).map(l => l.i))
      );
      if (found) tables.push(found);
      start = end;
    } else start++;
  }
  return tables;
}

/** Tables on the page among the `free` lines (by index); the lines they take are removed from `free`. */
export function findTables(scan: PageScan, free: Set<number>): FoundTable[] {
  const tables: FoundTable[] = [];
  for (const group of ruleGroups(scan.rules)) {
    const table = gridTable(scan, group, free);
    if (!table) continue;
    tables.push(table);
    table.lines.forEach(i => free.delete(i));
  }
  for (const table of alignedTables(scan, free)) {
    tables.push(table);
    table.lines.forEach(i => free.delete(i));
  }
  return tables;
}
