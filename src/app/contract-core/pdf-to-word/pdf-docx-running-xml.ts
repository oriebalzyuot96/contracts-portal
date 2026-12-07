import type { DocxFrame, DocxHeaderLine } from './pdf-docx.types';
import { HEAD, ROOT_NS, runProps, runXml, twips } from './pdf-docx-xml';

const RUNNING_LINE_RATIO = 1.2;
/** A single running line this wide, as a share of its frame, is let run past the frame instead of wrapping. */
const WIDE_LINE_SHARE = 0.9;
const WIDE_LINE_ROOM = 0.05;

/** A row of a header or footer: the lines set at one height, and the exact line box they get. */
interface RunningRow {
  readonly lines: readonly DocxHeaderLine[];
  readonly lineHeight: number;
  /** The box's edge nearest the page edge (its top in a header, its bottom in a footer), from that page edge. */
  readonly near: number;
}

const middleOf = (line: DocxHeaderLine): number => line.edge + line.height / 2;

/** The lines grouped into rows, ordered from the page edge inwards, each with its line box. */
function runningRows(lines: readonly DocxHeaderLine[]): RunningRow[] {
  const sorted = [...lines].sort((a, b) => middleOf(a) - middleOf(b));
  const groups: DocxHeaderLine[][] = [];
  for (const line of sorted) {
    const group = groups.at(-1);
    const anchor = group?.[0];
    if (group && anchor && Math.abs(middleOf(line) - middleOf(anchor)) < Math.min(line.look.size, anchor.look.size) * 0.4)
      group.push(line);
    else groups.push([line]);
  }
  return groups.map(group => {
    const lineHeight = Math.round(Math.max(...group.map(l => l.look.size)) * RUNNING_LINE_RATIO * 2) / 2;
    const middle = group.reduce((sum, l) => sum + middleOf(l), 0) / group.length;
    return { lines: group, lineHeight, near: Math.max(0, middle - lineHeight / 2) };
  });
}

/** The header or footer distance from the page edge: where the box of the row nearest the edge starts. */
export function runningDistance(lines: readonly DocxHeaderLine[]): number {
  return runningRows(lines)[0]?.near ?? 0;
}

/** How far in from the page edge a header or footer reaches: the far side of its innermost row. */
export function runningDepth(lines: readonly DocxHeaderLine[]): number {
  return Math.max(0, ...runningRows(lines).map(row => row.near + row.lineHeight));
}

function partsXml(line: DocxHeaderLine, dir: 'ltr' | 'rtl'): string {
  const rPr = runProps(line.look, dir);
  return line.parts
    .map(part =>
      part.field
        ? `<w:fldSimple w:instr=" ${part.field} "><w:r><w:rPr>${rPr}</w:rPr><w:t>1</w:t></w:r></w:fldSimple>`
        : runXml({ ...line.look, text: part.text ?? '' }, dir)
    )
    .join('');
}

/** One line alone on its row: centred, at the end side, or indented from the start side. */
function singleLineXml(line: DocxHeaderLine, frame: DocxFrame, spacing: string): string {
  const centre = line.x + line.width / 2;
  let pPr = (line.dir === 'rtl' ? '<w:bidi/>' : '') + spacing;
  const leftGap = line.x - frame.left;
  const rightGap = frame.right - (line.x + line.width);
  const startGap = line.dir === 'rtl' ? rightGap : leftGap;
  const endGap = line.dir === 'rtl' ? leftGap : rightGap;
  if (line.width >= (frame.right - frame.left) * WIDE_LINE_SHARE) {
    // A line that fills its frame (or runs past the paper edge) must not wrap in a font a little wider than the PDF's.
    const room = line.width * WIDE_LINE_ROOM;
    pPr += '<w:jc w:val="center"/>';
    pPr += `<w:ind w:left="${twips(Math.min(0, startGap) - room)}" w:right="${twips(Math.min(0, endGap) - room)}"/>`;
    return `<w:p><w:pPr>${pPr}</w:pPr>${partsXml(line, line.dir)}</w:p>`;
  }
  if (Math.abs(centre - (frame.left + frame.right) / 2) <= 4) pPr += '<w:jc w:val="center"/>';
  else if (endGap < startGap) {
    // In a bidi paragraph "right" is the end side, and the indents are logical too.
    pPr += '<w:jc w:val="right"/>';
    if (Math.abs(endGap) > 1) pPr += `<w:ind w:right="${twips(endGap)}"/>`;
  } else if (Math.abs(startGap) > 1) pPr += `<w:ind w:left="${twips(startGap)}"/>`;
  return `<w:p><w:pPr>${pPr}</w:pPr>${partsXml(line, line.dir)}</w:p>`;
}

/**
 * Pieces set side by side on one row ("Title ........ Page 2"), left to right in a left-to-right
 * paragraph, each piece after the first at a tab stop where it sat; right-to-left text keeps its
 * direction inside its own runs.
 */
function rowLinesXml(row: readonly DocxHeaderLine[], frame: DocxFrame, spacing: string): string {
  const pieces = [...row].sort((a, b) => a.x - b.x);
  const width = frame.right - frame.left;
  const tabs: string[] = [];
  let content = partsXml(pieces[0], pieces[0].dir);
  for (const piece of pieces.slice(1)) {
    const left = piece.x - frame.left;
    const right = piece.x + piece.width - frame.left;
    const centre = (left + right) / 2;
    if (Math.abs(centre - width / 2) <= 4) tabs.push(`<w:tab w:val="center" w:pos="${twips(centre)}"/>`);
    else if (width - right < left) tabs.push(`<w:tab w:val="right" w:pos="${twips(right)}"/>`);
    else tabs.push(`<w:tab w:val="left" w:pos="${twips(left)}"/>`);
    content += `<w:r><w:tab/></w:r>${partsXml(piece, piece.dir)}`;
  }
  const reach = Math.max(...pieces.map(p => p.x + p.width));
  const startGap = pieces[0].x - frame.left;
  const overhang = Math.min(0, frame.right - reach);
  const ind =
    Math.abs(startGap) > 1 || overhang
      ? `<w:ind w:left="${twips(startGap)}"${overhang ? ` w:right="${twips(overhang)}"` : ''}/>`
      : '';
  return `<w:p><w:pPr><w:tabs>${tabs.join('')}</w:tabs>${spacing}${ind}</w:pPr>${content}</w:p>`;
}

/**
 * word/header1.xml or footer1.xml: one paragraph per row, pieces of a row at tab stops, the page
 * number and count as fields. Each row gets an exact line height centred on the PDF line, and the
 * space between rows, so the rows land where the PDF has them.
 */
export function runningPartXml(
  kind: 'hdr' | 'ftr',
  lines: readonly DocxHeaderLine[],
  frame: DocxFrame
): string {
  const rows = runningRows(lines);
  // A footer is written top to bottom, so its rows go from the innermost outwards.
  const ordered = kind === 'hdr' ? rows : [...rows].reverse();
  const paragraphs = ordered.map((row, index) => {
    const previous = ordered[index - 1];
    let before = 0;
    if (previous)
      before =
        kind === 'hdr'
          ? row.near - (previous.near + previous.lineHeight)
          : previous.near - (row.near + row.lineHeight);
    const spacing = `<w:spacing w:before="${twips(Math.max(0, before))}" w:after="0" w:line="${twips(row.lineHeight)}" w:lineRule="exact"/>`;
    return row.lines.length > 1
      ? rowLinesXml(row.lines, frame, spacing)
      : singleLineXml(row.lines[0], frame, spacing);
  });
  const tag = kind === 'hdr' ? 'w:hdr' : 'w:ftr';
  return `${HEAD}<${tag} ${ROOT_NS}>${paragraphs.join('') || '<w:p/>'}</${tag}>`;
}
