import type { Para } from './body';
import { borderXml, shdXml } from './common';
import { readTap, Tap } from './tap';

interface Row {
  cells: string[][];
  tap: Tap;
}

const depthOf = (p: Para) => (p.pap.inTable ? Math.max(1, p.pap.itap ?? 1) : 0);
const isRowEnd = (p: Para, depth: number) => (depth === 1 ? !!p.pap.ttp : !!p.pap.innerTtp);
const isCellEnd = (p: Para, depth: number) => (depth === 1 ? p.mark === '\u0007' : !!p.pap.innerCell);

/**
 * Groups table paragraphs into rows and cells ([MS-DOC] 2.4.3): a cell ends with a cell mark
 * (or, nested, an inner-cell paragraph) and a row with its TTP paragraph, which carries the
 * row's table properties. Paragraphs outside tables are written as they are.
 */
export function tableXml(paras: Para[], paragraph: (p: Para) => string): string {
  let i = 0;
  const level = (depth: number): string[] => {
    const out: string[] = [];
    while (i < paras.length) {
      const d = depthOf(paras[i]);
      if (d < depth) break;
      if (d === depth) out.push(paragraph(paras[i++]));
      else out.push(table(depth + 1));
    }
    return out;
  };
  const row = (depth: number): Row | null => {
    const cells: string[][] = [];
    let blocks: string[] = [];
    while (i < paras.length) {
      const p = paras[i];
      const d = depthOf(p);
      if (d < depth) break;
      if (d > depth) {
        blocks.push(table(d));
        continue;
      }
      if (isRowEnd(p, depth)) {
        i++;
        if (blocks.length) cells.push(blocks);
        return { cells, tap: readTap(p.pap.tableSprms ?? []) };
      }
      i++;
      blocks.push(paragraph(p));
      if (isCellEnd(p, depth)) {
        cells.push(blocks);
        blocks = [];
      }
    }
    if (blocks.length) cells.push(blocks);
    return cells.length ? { cells, tap: readTap([]) } : null;
  };
  const table = (depth: number): string => {
    const rows: Row[] = [];
    while (i < paras.length && depthOf(paras[i]) >= depth) {
      const start = i;
      const r = row(depth);
      if (r) rows.push(r);
      if (i === start) i++;
    }
    return writeTable(rows);
  };
  return level(0).join('');
}

function writeTable(rows: Row[]): string {
  if (!rows.length) return '';
  // The grid: every cell edge of every row.
  const edges = [...new Set(rows.flatMap((r) => edgesOf(r)))].sort((a, b) => a - b);
  const grid = edges.slice(1).map((e, k) => Math.max(0, e - edges[k]));
  const first = rows[0].tap;
  let tblPr = '';
  if (first.bidi) tblPr += '<w:bidiVisual/>';
  tblPr += first.width && first.width.type !== 'nil' ? `<w:tblW w:w="${first.width.w}" w:type="${first.width.type}"/>` : '<w:tblW w:w="0" w:type="auto"/>';
  if (first.jc && first.jc !== 'left') tblPr += `<w:jc w:val="${first.jc}"/>`;
  const left = first.indent ?? first.centers[0] ?? 0;
  if (left) tblPr += `<w:tblInd w:w="${left}" w:type="dxa"/>`;
  const b = first.borders;
  const borders = (['top', 'left', 'bottom', 'right', 'insideH', 'insideV'] as const).map((s) => borderXml(s, b[s])).join('');
  if (borders) tblPr += `<w:tblBorders>${borders}</w:tblBorders>`;
  if (!first.autofit) tblPr += '<w:tblLayout w:type="fixed"/>';
  const mar = first.cellMargins;
  const gap = first.gapHalf;
  const marXml =
    (mar.top !== undefined ? `<w:top w:w="${mar.top}" w:type="dxa"/>` : '') +
    `<w:left w:w="${mar.left ?? gap}" w:type="dxa"/>` +
    (mar.bottom !== undefined ? `<w:bottom w:w="${mar.bottom}" w:type="dxa"/>` : '') +
    `<w:right w:w="${mar.right ?? gap}" w:type="dxa"/>`;
  tblPr += `<w:tblCellMar>${marXml}</w:tblCellMar>`;
  const body = rows.map((r) => rowXml(r, edges)).join('');
  return `<w:tbl><w:tblPr>${tblPr}</w:tblPr><w:tblGrid>${grid.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${body}</w:tbl>`;
}

function edgesOf(r: Row): number[] {
  const c = r.tap.centers;
  if (c.length >= 2) return c;
  // A row without a cell definition: equal cells over six inches.
  const n = Math.max(1, r.cells.length);
  return Array.from({ length: n + 1 }, (_, k) => Math.round((k * 8640) / n));
}

function rowXml(r: Row, edges: number[]): string {
  const tap = r.tap;
  const centers = edgesOf(r);
  let trPr = '';
  if (tap.cantSplit) trPr += '<w:cantSplit/>';
  if (tap.height) trPr += `<w:trHeight w:val="${Math.abs(tap.height)}"${tap.height < 0 ? ' w:hRule="exact"' : ''}/>`;
  if (tap.header) trPr += '<w:tblHeader/>';
  const before = Math.max(0, edges.indexOf(centers[0]));
  if (before) trPr = `<w:gridBefore w:val="${before}"/>` + trPr;
  let cells = '';
  for (let k = 0; k < r.cells.length; k++) {
    const tc = tap.cells[k];
    // A cell merged into the one before it widens that cell; its content is empty by definition.
    if (tc?.merged && cells) continue;
    let endK = k + 1;
    while (tap.cells[endK]?.merged && endK < r.cells.length) endK++;
    const x0 = centers[k] ?? centers[centers.length - 1];
    const x1 = centers[endK] ?? x0 + 1440;
    const span = Math.max(1, edges.indexOf(x1) - edges.indexOf(x0));
    let tcPr = `<w:tcW w:w="${Math.max(0, x1 - x0)}" w:type="dxa"/>`;
    if (span > 1) tcPr += `<w:gridSpan w:val="${span}"/>`;
    if (tc?.vMerge) tcPr += tc.vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>';
    if (tc) {
      const bx = (['top', 'left', 'bottom', 'right'] as const).map((s) => borderXml(s, tc.borders[s])).join('');
      if (bx) tcPr += `<w:tcBorders>${bx}</w:tcBorders>`;
      tcPr += shdXml(tc.shd);
      if (tc.noWrap) tcPr += '<w:noWrap/>';
      if (tc.vAlign && tc.vAlign !== 'top') tcPr += `<w:vAlign w:val="${tc.vAlign}"/>`;
    }
    const content = r.cells[k].join('');
    cells += `<w:tc><w:tcPr>${tcPr}</w:tcPr>${/^<w:p[ >]/.test(r.cells[k][r.cells[k].length - 1] ?? '') ? content : content + '<w:p/>'}</w:tc>`;
  }
  return `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${cells}</w:tr>`;
}
