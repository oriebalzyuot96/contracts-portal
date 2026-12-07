import { FONT_TABLE } from '../word/engine/pdf-text-export/font-map';
import { escapeXml, xmlColour } from './utils';
import type { DocxBackground, DocxParagraph, DocxParagraphRun, DocxTableCell } from './pdf-docx.types';

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const ROOT_NS =
  `xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';

const EMU_PER_POINT = 12700;
const CLASS_FONT = { serif: 'Times New Roman', sans: 'Arial', mono: 'Courier New' } as const;
const KNOWN_FONTS = new Set(FONT_TABLE.flatMap(mapping => mapping.names));

export { escapeXml };

/** The Word font standing in for a PDF font: its own name when the editor knows it, else one of its class. */
export function wordFontOf(run: Pick<DocxParagraphRun, 'font' | 'fontClass'>): string | null {
  if (run.font && KNOWN_FONTS.has(run.font.toLowerCase())) return run.font;
  return run.fontClass ? CLASS_FONT[run.fontClass] : null;
}

/** The largest font size Word takes, in half points (1638 pt): a watermark across a page is set far larger than body text. */
const MAX_HALF_POINTS = 3276;

export function runProps(run: DocxParagraphRun, dir: 'ltr' | 'rtl'): string {
  const halfPoints = Math.min(MAX_HALF_POINTS, Math.max(12, Math.round(run.size * 2)));
  const font = wordFontOf(run);
  let rPr = '';
  if (font) {
    const name = escapeXml(font);
    rPr += `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}"/>`;
  }
  if (run.bold) rPr += '<w:b/><w:bCs/>';
  if (run.italic) rPr += '<w:i/><w:iCs/>';
  if (run.noProof) rPr += '<w:noProof/>';
  if (run.color && run.color !== '000000') rPr += `<w:color w:val="${xmlColour(run.color)}"/>`;
  const spacing = dir === 'ltr' && run.letterFit ? Math.round(run.letterFit * run.size * 20) : 0;
  if (spacing) rPr += `<w:spacing w:val="${spacing}"/>`;
  rPr += `<w:sz w:val="${halfPoints}"/><w:szCs w:val="${halfPoints}"/>`;
  if (run.underline) rPr += '<w:u w:val="single"/>';
  if (run.shade) rPr += `<w:shd w:val="clear" w:color="auto" w:fill="${xmlColour(run.shade, 'FFFFFF')}"/>`;
  if (dir === 'rtl') rPr += '<w:rtl/>';
  return rPr;
}

/** A run's text, its tabs written as tab elements. */
export function runXml(run: DocxParagraphRun, dir: 'ltr' | 'rtl'): string {
  if (run.footnoteId !== undefined || run.footnoteMark) {
    const mark = run.footnoteMark ? '<w:footnoteRef/>' : `<w:footnoteReference w:id="${run.footnoteId}"/>`;
    const half = Math.min(MAX_HALF_POINTS, Math.max(12, Math.round(run.size * 2)));
    return `<w:r><w:rPr><w:sz w:val="${half}"/><w:szCs w:val="${half}"/><w:vertAlign w:val="superscript"/></w:rPr>${mark}</w:r>`;
  }
  const body = run.text
    .split(/(\t|\n)/)
    .map(piece => (piece === '\t' ? '<w:tab/>' : piece === '\n' ? '<w:br/>' : piece ? `<w:t xml:space="preserve">${escapeXml(piece)}</w:t>` : ''))
    .join('');
  return body ? `<w:r><w:rPr>${runProps(run, dir)}</w:rPr>${body}</w:r>` : '';
}

export const twips = (points: number): number => Math.round(points * 20);

export function paragraphXml(p: DocxParagraph, leading = '', section = ''): string {
  if (p.table) return tableBlockXml(p, leading);
  let pPr = '';
  if (p.pageBreakBefore) pPr += '<w:pageBreakBefore/>';
  const list = p.list;
  if (list?.numId !== undefined) pPr += `<w:numPr><w:ilvl w:val="${list.level ?? 0}"/><w:numId w:val="${list.numId}"/></w:numPr>`;
  if (p.tabs?.length) pPr += `<w:tabs>${p.tabs.map(pos => `<w:tab w:val="left" w:pos="${twips(pos)}"/>`).join('')}</w:tabs>`;
  if (p.dir === 'rtl') pPr += '<w:bidi/>';
  const exact = p.lineHeight ? Math.max(p.lineHeight, p.size) : 0;
  if (p.runs) pPr += `<w:spacing w:before="${twips(p.spaceBefore)}" w:after="0"${exact ? ` w:line="${twips(exact)}" w:lineRule="exact"` : ''}/>`;
  else if (p.spaceBefore) pPr += `<w:spacing w:before="${twips(p.spaceBefore)}"/>`;
  if (p.indent || p.firstLine || p.rightIndent) {
    const right = p.rightIndent ? ` w:right="${twips(p.rightIndent)}"` : '';
    const hanging = (p.firstLine ?? 0) < 0 ? ` w:hanging="${twips(-(p.firstLine ?? 0))}"` : '';
    const first = (p.firstLine ?? 0) > 0 ? ` w:firstLine="${twips(p.firstLine ?? 0)}"` : '';
    pPr += `<w:ind w:left="${twips(p.indent ?? 0)}"${right}${hanging}${first}/>`;
  }
  const align = p.align ?? (p.center ? 'center' : 'left');
  if (align === 'center' || align === 'both' || align === 'distribute') pPr += `<w:jc w:val="${align}"/>`;
  else if (align === 'right' && p.dir === 'ltr') pPr += '<w:jc w:val="right"/>';
  if (list?.numId !== undefined) {
    const half = Math.min(MAX_HALF_POINTS, Math.max(12, Math.round(p.size * 2)));
    pPr += `<w:rPr>${list.bold ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${half}"/><w:szCs w:val="${half}"/></w:rPr>`;
  }
  pPr += section;
  const runs: readonly DocxParagraphRun[] = p.runs ?? [
    { text: p.text, size: p.size, bold: p.bold },
  ];
  const runsXml = (p.runs ? runs : p.text ? runs : []).map(run => runXml(run, p.dir)).join('');
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${leading}${runsXml}</w:p>`;
}

const NO_BORDERS = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
  .map(side => `<w:${side} w:val="nil"/>`)
  .join('');

/**
 * A cell's borders by their physical sides. In a right-to-left table the leading edge is the right
 * one (ECMA-376 17.4.67: start is the leading edge, end the trailing edge), so the sides are written
 * as w:start and w:end there and as w:left and w:right in a left-to-right table.
 */
function cellBordersXml(cell: DocxTableCell, rtl: boolean): string {
  const borders = cell.borders;
  if (!borders) return '';
  const order = rtl
    ? ([['top', 'top'], ['start', 'right'], ['bottom', 'bottom'], ['end', 'left']] as const)
    : ([['top', 'top'], ['left', 'left'], ['bottom', 'bottom'], ['right', 'right']] as const);
  const sides = order.map(([name, side]) => {
    const border = borders[side];
    return border
      ? `<w:${name} w:val="single" w:sz="${Math.max(2, Math.round(border.width * 8))}" w:space="0" w:color="${xmlColour(border.color)}"/>`
      : `<w:${name} w:val="nil"/>`;
  });
  return `<w:tcBorders>${sides.join('')}</w:tcBorders>`;
}

const NO_CELL_MARGINS = ['top', 'left', 'bottom', 'right'].map(side => `<w:${side} w:w="0" w:type="dxa"/>`).join('');

/** An empty line of exactly the given height: the space above a table, the page break or picture it starts a page with. */
function spacerXml(height: number, pageBreakBefore: boolean, leading: string): string {
  const pPr =
    (pageBreakBefore ? '<w:pageBreakBefore/>' : '') +
    `<w:spacing w:before="0" w:after="0" w:line="${Math.max(20, twips(height))}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>`;
  return `<w:p><w:pPr>${pPr}</w:pPr>${leading}</w:p>`;
}

/** Word rejects the whole file as unreadable when a cell is empty or ends with a nested table: the last child must be a paragraph. */
function cellContentXml(cell: DocxTableCell): string {
  const content = cell.paragraphs.map(p => paragraphXml(p)).join('');
  return content.endsWith('</w:p>') ? content : content + '<w:p/>';
}

/** A table without borders, its rows of exact height, preceded by the space above it. */
function tableBlockXml(p: DocxParagraph, leading: string): string {
  const table = p.table;
  if (!table) return '';
  const lead = p.spaceBefore > 0 || p.pageBreakBefore || leading ? spacerXml(p.spaceBefore, p.pageBreakBefore, leading) : '';
  const total = table.widths.reduce((sum, w) => sum + twips(w), 0);
  const grid = table.widths.map(w => `<w:gridCol w:w="${twips(w)}"/>`).join('');
  const rows = table.rows
    .map(row => {
      let column = 0;
      const cells = row.cells
        .map(cell => {
          const span = cell.span ?? 1;
          const width = table.widths.slice(column, column + span).reduce((sum, w) => sum + twips(w), 0);
          column += span;
          return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${cell.vMerge ? `<w:vMerge${cell.vMerge === 'restart' ? ' w:val="restart"' : ''}/>` : ''}${cellBordersXml(cell, table.rtl)}${cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${xmlColour(cell.fill, 'FFFFFF')}"/>` : ''}</w:tcPr>${cellContentXml(cell)}</w:tc>`;
        })
        .join('');
      const hRule = table.flow ? 'atLeast' : 'exact';
      return `<w:tr><w:trPr><w:trHeight w:val="${twips(row.height)}" w:hRule="${hRule}"/>${row.header ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
    })
    .join('');
  return (
    lead +
    `<w:tbl><w:tblPr>${table.rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${total}" w:type="dxa"/><w:tblInd w:w="${twips(table.indent)}" w:type="dxa"/>` +
    `<w:tblBorders>${NO_BORDERS}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>${NO_CELL_MARGINS}</w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`
  );
}

/** The picture of a page's graphics, anchored to the page behind the text and as large as the page. */
export function backgroundAnchorXml(relId: string, id: number, width: number, height: number): string {
  const cx = Math.round(width * EMU_PER_POINT);
  const cy = Math.round(height * EMU_PER_POINT);
  const name = `Page ${id} graphics`;
  return (
    '<w:r><w:drawing>' +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${id}" behindDoc="1" locked="1" layoutInCell="0" allowOverlap="1">` +
    '<wp:simplePos x="0" y="0"/>' +
    '<wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>' +
    '<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>' +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>` +
    `<wp:docPr id="${id}" name="${name}" descr=""/><wp:cNvGraphicFramePr/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr><a:picLocks noSelect="1" noMove="1" noResize="1"/></pic:cNvPicPr></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>'
  );
}

export const mediaName = (index: number, mime: DocxBackground['mime']): string =>
  `media/page${index + 1}.${mime === 'image/png' ? 'png' : 'jpg'}`;
