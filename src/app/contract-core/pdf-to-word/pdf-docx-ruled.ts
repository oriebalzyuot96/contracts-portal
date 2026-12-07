import { cutAtColumns } from './pdf-docx-cell-lines';
import { MIN_RULE, rulesOf, TOLERANCE, type Segment } from './pdf-docx-ruled-rules';
import { shadedBy } from './pdf-docx-ruled-shade';
import type { DocxBorder, DocxShape, DocxSourceLine, DocxSourcePage } from './pdf-docx.types';

const FILL_SHARE = 0.6;
const FILL_OVERSIZE = 1.2;
/** A line this many times wider than the cell its middle falls in belongs to the cell it starts in. */
const WIDE_LINE = 1.2;
/** The dot drawn where the pieces of a rule meet lies this close to the rule. */
const JOINT = 1.5;
const CUT_SLACK = 0.01;

export interface RuledCell {
  readonly r0: number;
  readonly r1: number;
  readonly c0: number;
  readonly c1: number;
  readonly lines: DocxSourceLine[];
  readonly fill?: string;
  readonly borders: { top?: DocxBorder; bottom?: DocxBorder; left?: DocxBorder; right?: DocxBorder;
  };
}

/** A grid drawn with rules: column and row boundaries in points, and its cells with spans, fills and borders. */
export interface RuledTable {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly cells: readonly RuledCell[];
  readonly header: boolean;
  readonly lines: readonly DocxSourceLine[];
  /** The shapes the table is drawn with: they leave the page's shapes once the table is written. */
  readonly owned: ReadonlySet<DocxShape>;
}

const centreOf = (line: DocxSourceLine): { x: number; y: number } => ({ x: line.x + line.width / 2, y: line.y + line.height / 2 });

function components(segments: readonly Segment[]): Segment[][] {
  const parent = segments.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const vertical = new Map<number, number[]>();
  segments.forEach((segment, index) => {
    if (segment.horizontal) return;
    const key = Math.floor(segment.pos / TOLERANCE);
    const list = vertical.get(key);
    if (list) list.push(index);
    else vertical.set(key, [index]);
  });
  segments.forEach((segment, index) => {
    if (!segment.horizontal) return;
    const from = Math.floor((segment.from - TOLERANCE) / TOLERANCE);
    const to = Math.floor((segment.to + TOLERANCE) / TOLERANCE);
    for (let key = from; key <= to; key++) {
      for (const other of vertical.get(key) ?? []) {
        const cross = segments[other];
        if (
          cross.pos >= segment.from - TOLERANCE &&
          cross.pos <= segment.to + TOLERANCE &&
          segment.pos >= cross.from - TOLERANCE &&
          segment.pos <= cross.to + TOLERANCE
        )
          parent[find(index)] = find(other);
      }
    }
  });
  const groups = new Map<number, Segment[]>();
  segments.forEach((s, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), s]));
  return [...groups.values()];
}

function cluster(values: readonly number[]): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last === undefined || v - last > TOLERANCE) out.push(v);
  }
  return out;
}

const EDGE_ONLY: DocxBorder = { color: '', width: 0 };

/** The edge along a span: the border drawn there, EDGE_ONLY where only the edge of a filled box lies, or none. */
function edgeOf(segments: readonly Segment[], horizontal: boolean, pos: number, from: number, to: number): DocxBorder | undefined {
  const near = segments.filter(s => s.horizontal === horizontal && Math.abs(s.pos - pos) <= TOLERANCE);
  let reach = from + 1;
  for (const s of [...near].sort((a, b) => a.from - b.from))
    if (s.from <= reach + TOLERANCE && s.to > reach) reach = s.to;
  if (reach < to - 1) return undefined;
  return near.find(s => !s.virtual)?.border ?? EDGE_ONLY;
}

const drawn = (border: DocxBorder | undefined): DocxBorder | undefined => (border === EDGE_ONLY ? undefined : border);

const area = (b: { width: number; height: number }): number => b.width * b.height;

function overlapShare(cell: { x: number; y: number; width: number; height: number }, fill: DocxShape): number {
  const w = Math.min(cell.x + cell.width, fill.x + fill.width) - Math.max(cell.x, fill.x);
  const h = Math.min(cell.y + cell.height, fill.y + fill.height) - Math.max(cell.y, fill.y);
  return w > 0 && h > 0 ? (w * h) / Math.max(1, area(cell)) : 0;
}

/**
 * A cell that spans rows and holds text on rows below its first is written as one cell per row,
 * each with the lines that sit in it: the text keeps its place, and the rows keep their heights.
 */
function splitTall(cell: RuledCell, ys: readonly number[]): RuledCell[] {
  if (cell.r1 === cell.r0) return [cell];
  const rowOf = (line: DocxSourceLine): number => {
    const middle = line.y + line.height / 2;
    for (let r = cell.r0; r <= cell.r1; r++) if (middle < ys[r + 1]) return r;
    return cell.r1;
  };
  if (!cell.lines.some(line => rowOf(line) > cell.r0)) return [cell];
  return Array.from({ length: cell.r1 - cell.r0 + 1 }, (_, i): RuledCell => {
    const r = cell.r0 + i;
    return {
      ...cell,
      r0: r,
      r1: r,
      lines: cell.lines.filter(line => rowOf(line) === r),
      borders: { ...cell.borders, top: r === cell.r0 ? cell.borders.top : undefined, bottom: r === cell.r1 ? cell.borders.bottom : undefined },
    };
  });
}

function tableOf(group: readonly Segment[], fills: readonly DocxShape[],
  highlights: readonly DocxShape[],
  lines: readonly DocxSourceLine[]): RuledTable | null {
  const hs = group.filter(s => s.horizontal);
  const vs = group.filter(s => !s.horizontal);
  if (hs.length < 2 || vs.length < 2) return null;
  const left = Math.min(...hs.map(s => s.from), ...vs.map(s => s.pos));
  const right = Math.max(...hs.map(s => s.to), ...vs.map(s => s.pos));
  const top = Math.min(...vs.map(s => s.from), ...hs.map(s => s.pos));
  const bottom = Math.max(...vs.map(s => s.to), ...hs.map(s => s.pos));
  const xs = cluster([left, right, ...vs.map(s => s.pos)]);
  const ys = cluster([top, bottom, ...hs.map(s => s.pos)]);
  const nc = xs.length - 1;
  const nr = ys.length - 1;
  if (nc < 1 || nr < 1 || nc * nr < 2) return null;
  const visited = Array.from({ length: nr }, () => new Array<boolean>(nc).fill(false));
  const tableArea = (right - left) * (bottom - top);
  const usable = fills.filter(f => area(f) <= tableArea * FILL_OVERSIZE);
  const used = new Set<DocxShape>();
  const cells: RuledCell[] = [];
  for (let r = 0; r < nr; r++)
    for (let c = 0; c < nc; c++) {
      if (visited[r][c]) continue;
      let c1 = c;
      while (c1 + 1 < nc && !visited[r][c1 + 1] && !edgeOf(group, false, xs[c1 + 1], ys[r], ys[r + 1])) c1++;
      let r1 = r;
      const open = (row: number) => {
        for (let k = c; k <= c1; k++) if (visited[row + 1][k] || edgeOf(group, true, ys[row + 1], xs[k], xs[k + 1])) return false;
        return true;
      };
      while (r1 + 1 < nr && open(r1)) r1++;
      for (let i = r; i <= r1; i++) for (let k = c; k <= c1; k++) visited[i][k] = true;
      const box = { x: xs[c], y: ys[r], width: xs[c1 + 1] - xs[c], height: ys[r1 + 1] - ys[r] };
      const fill = [...usable].reverse().find(f => overlapShare(box, f) >= FILL_SHARE);
      if (fill) used.add(fill);
      const border = {
        top: drawn(edgeOf(group, true, ys[r], xs[c], xs[c1 + 1])),
        bottom: drawn(edgeOf(group, true, ys[r1 + 1], xs[c], xs[c1 + 1])),
        left: drawn(edgeOf(group, false, xs[c], ys[r], ys[r1 + 1])),
        right: drawn(edgeOf(group, false, xs[c1 + 1], ys[r], ys[r1 + 1])),
      };
      cells.push({ r0: r, r1, c0: c, c1, lines: [], fill: fill?.fill ?? undefined, borders: border });
    }
  if (cells.length < 2) return null;
  const inside = lines.filter(line => {
    const m = centreOf(line);
    return m.x >= xs[0] - 1 && m.x <= xs[nc] + 1 && m.y >= ys[0] - 1 && m.y <= ys[nr] + 1;
  });
  const ruleThrough = (stop: { from: number; x: number }, line: DocxSourceLine): boolean => {
    const reach = Math.max(2, line.height / 4);
    const y = centreOf(line).y;
    return xs.some(x => x > stop.from - 1 && x < stop.x + 1 && !!drawn(edgeOf(group, false, x, y - reach, y + reach)));
  };
  /** A row whose cells read as one line is cut at each gap in the text that a rule of the grid runs through. */
  const pieces = inside.flatMap(line => {
    const starts = (line.stops ?? []).filter(stop => ruleThrough(stop, line)).map(stop => stop.x);
    return starts.length ? cutAtColumns(line, starts, CUT_SLACK) : [line];
  });
  for (const line of pieces) {
    const m = centreOf(line);
    const holds = (cell: RuledCell, x: number) =>
      x >= xs[cell.c0] - 1 && x <= xs[cell.c1 + 1] + 1 && m.y >= ys[cell.r0] - 1 && m.y <= ys[cell.r1 + 1] + 1;
    let home = cells.find(cell => holds(cell, m.x));
    if (home && line.width > (xs[home.c1 + 1] - xs[home.c0]) * WIDE_LINE) {
      const lead = line.dir === 'rtl' ? line.x + line.width - 1 : line.x + 1;
      home = cells.find(cell => holds(cell, lead)) ?? home;
    }
    home?.lines.push(line);
  }
  const shading = highlights.filter(box => !used.has(box));
  for (const box of shading)
    for (const cell of cells)
      cell.lines.forEach((line, at) => {
        const made = shadedBy(line, box);
        if (!made) return;
        cell.lines[at] = made;
        used.add(box);
      });
  const onRule = (x: number, y: number): boolean =>
    group.some(
      s => !s.virtual && Math.abs(s.pos - (s.horizontal ? y : x)) <= JOINT && (s.horizontal ? x : y) >= s.from - JOINT && (s.horizontal ? x : y) <= s.to + JOINT
    );
  const joints = fills.filter(f => Math.max(f.width, f.height) < MIN_RULE && onRule(f.x + f.width / 2, f.y + f.height / 2));
  const settled = cells.flatMap(cell => splitTall(cell, ys));
  cells.splice(0, cells.length, ...settled);
  const first = cells.filter(cell => cell.r0 === 0);
  const rest = cells.filter(cell => cell.r0 > 0);
  const shaded = first.every(cell => cell.fill) && (!rest.length || rest.some(cell => cell.fill !== first[0].fill));
  const bold = first.every(cell => cell.lines.length > 0 && cell.lines.every(line => line.bold));
  return {
    xs,
    ys,
    cells,
    header: nr > 1 && (shaded || bold),
    lines: inside,
    owned: new Set<DocxShape>([...group.flatMap(s => s.shapes), ...used, ...joints]),
  };
}

/** The page with its ruled grids found and the shapes they are drawn with taken out of its shapes. */
export function withRuledTables(page: DocxSourcePage): DocxSourcePage {
  const tables = findRuledTables(page.shapes ?? [], page.lines.filter(line => line.text.trim()));
  if (!tables.length) return page;
  const owned = new Set(tables.flatMap(table => [...table.owned]));
  return { ...page, shapes: (page.shapes ?? []).filter(shape => !owned.has(shape)), ruledTables: tables };
}

/** The grids drawn with rules on a page, with the text lines inside them given to their cells. */
export function findRuledTables(shapes: readonly DocxShape[], lines: readonly DocxSourceLine[]): RuledTable[] {
  const { segments, fills, highlights } = rulesOf(shapes);
  const found: RuledTable[] = [];
  for (const group of components(segments)) {
    const table = tableOf(group, fills, highlights, lines);
    if (table) found.push(table);
  }
  return found.sort((a, b) => a.ys[0] - b.ys[0]);
}
