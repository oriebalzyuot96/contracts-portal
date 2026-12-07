import type { DocxFrame, DocxParagraph, DocxTable, DocxTableRow } from './pdf-docx.types';

const WIDTH_SLACK = 3;
const FOOT_SLACK = 2;
const TOP_ROWS = 1.5;

const rowText = (row: DocxTableRow): string =>
  row.cells.map(cell => cell.paragraphs.map(p => (p.runs ? p.runs.map(run => run.text).join('') : p.text)).join(' ').trim()).join('\u0001');

const heightOf = (table: DocxTable): number => table.rows.reduce((sum, row) => sum + row.height, 0);

function sameGrid(a: DocxTable, b: DocxTable): boolean {
  return (
    !a.flow &&
    !b.flow &&
    a.rtl === b.rtl &&
    !!a.bordered === !!b.bordered &&
    a.widths.length === b.widths.length &&
    a.widths.every((width, c) => Math.abs(width - b.widths[c]) <= WIDTH_SLACK)
  );
}

/** Where a joined table's last part sits: the paragraph that holds it, and the page and bottom of that part. */
interface Open {
  readonly page: number;
  readonly at: number;
  readonly bottom: number;
}

/**
 * Joins a table that runs to the foot of a page with the table of the same columns that starts the
 * next page, as Word keeps one table across a page break: the rows of the later part move into the
 * earlier table, and when the later part opens with the earlier table's first row again, that row
 * is marked to repeat on each page instead of being kept twice. The table then breaks where its next
 * row no longer fits, which is where the PDF broke it, since the earlier part already reached the foot.
 * `joinable` says whether page `i` may run on into page `i + 1` (no section ends between them).
 */
export function joinPageTables(
  pages: readonly (readonly DocxParagraph[])[],
  frames: readonly DocxFrame[],
  joinable: (index: number) => boolean
): DocxParagraph[][] {
  const out = pages.map(list => [...list]);
  let open: Open | null = null;
  for (let i = 0; i < out.length - 1; i++) {
    const list = out[i];
    const last = list.at(-1);
    if (list.length && last?.table) open = { page: i, at: list.length - 1, bottom: (last.top ?? 0) + heightOf(last.table) };
    else if (list.length) open = null;
    const next = out[i + 1][0];
    const holder = open ? out[open.page][open.at] : undefined;
    const a = holder?.table;
    const b = next?.table;
    if (!open || !a || !b || !joinable(i) || !sameGrid(a, b)) {
      if (!list.length) open = null;
      continue;
    }
    const repeated = a.rows.length > 0 && b.rows.length > 1 && rowText(a.rows[0]) === rowText(b.rows[0]);
    const moving = repeated ? b.rows.slice(1) : b.rows;
    const frame = frames[i + 1] ?? frames[i];
    const nearFoot = (frames[i] ?? frame).bottom - open.bottom < (moving[0]?.height ?? 0) + FOOT_SLACK;
    const atTop = (next.top ?? frame.top) - frame.top <= (b.rows[0]?.height ?? 0) * TOP_ROWS;
    if (!nearFoot || !atTop || !moving.length) {
      if (!list.length) open = null;
      continue;
    }
    const rows = repeated ? [{ ...a.rows[0], header: true }, ...a.rows.slice(1), ...moving] : [...a.rows, ...moving];
    out[open.page][open.at] = { ...holder, table: { ...a, rows } };
    out[i + 1] = out[i + 1].slice(1);
    open = out[i + 1].length ? null : { ...open, bottom: (next.top ?? frame.top) + heightOf(b) };
  }
  return out;
}
