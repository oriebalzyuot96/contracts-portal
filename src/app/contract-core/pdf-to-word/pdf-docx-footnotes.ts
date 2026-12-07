import { withoutMarker } from './pdf-docx-lists';
import { HEAD, paragraphXml, ROOT_NS } from './pdf-docx-xml';
import type {
  DocxFootnote,
  DocxFrame,
  DocxParagraph,
  DocxParagraphRun,
  DocxRun,
  DocxShape,
  DocxSourceLine,
  DocxSourcePage,
} from './pdf-docx.types';

const FOOTNOTE_REGION = 0.5;
const SMALLER = 0.9;
const SUPERSCRIPT = 0.8;
const MARK = /^(\d{1,2}|[*†‡§]+)(?=\s|$)/;
const SEPARATOR_SHARE = 0.45;
const SEPARATOR_REACH = 24;

/** A footnote found on a page: its mark, and the lines of its text without the mark's own line pieces. */
export interface FoundFootnote {
  readonly id: number;
  readonly mark: string;
  readonly lines: DocxSourceLine[];
}

export interface FootnotePages {
  readonly pages: DocxSourcePage[];
  readonly footnotes: FoundFootnote[];
}

function dominantSize(pages: readonly DocxSourcePage[]): number {
  const weights = new Map<number, number>();
  for (const page of pages)
    for (const line of page.lines) {
      const size = Math.round(line.size * 2) / 2;
      weights.set(size, (weights.get(size) ?? 0) + line.text.trim().length);
    }
  return [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

const markOf = (line: DocxSourceLine): string => MARK.exec(line.text.trim())?.[1] ?? '';

/** The footnote lines at the foot of a page: small lines from the first one that starts with a mark. */
function footnoteLines(page: DocxSourcePage, body: number): DocxSourceLine[] {
  const small = page.lines.filter(
    line => line.text.trim() && line.size <= body * SMALLER && line.y >= page.height * FOOTNOTE_REGION
  );
  const sorted = [...small].sort((a, b) => a.y - b.y || a.x - b.x);
  const start = sorted.findIndex(line => markOf(line));
  if (start < 0) return [];
  const top = sorted[start].y;
  const bodyBelow = page.lines.some(line => line.size > body * SMALLER && line.text.trim() && line.y > top);
  return bodyBelow ? [] : sorted.slice(start);
}

function groupNotes(lines: readonly DocxSourceLine[]): { mark: string; lines: DocxSourceLine[] }[] {
  const notes: { mark: string; lines: DocxSourceLine[] }[] = [];
  for (const line of lines) {
    const mark = markOf(line);
    if (mark) notes.push({ mark, lines: [line] });
    else notes.at(-1)?.lines.push(line);
  }
  return notes;
}

/** Finds the first unused superscript piece of a body line that spells the mark. */
function referenceIn(lines: readonly DocxSourceLine[], mark: string, taken: Set<DocxRun>): { line: DocxSourceLine; run: DocxRun } | null {
  for (const line of lines)
    for (const run of line.runs ?? [])
      if (!taken.has(run) && run.text.trim() === mark && run.size <= line.size * SUPERSCRIPT) return { line, run };
  return null;
}

/**
 * Footnotes of a document: the small lines at the foot of a page that start with a number or a
 * symbol, whose mark also sits as a raised piece in the page's text. Both leave the page's lines:
 * the mark becomes a reference, the lines a footnote. Notes without a mark in the text stay text.
 */
export function findFootnotes(pages: readonly DocxSourcePage[]): FootnotePages {
  const body = dominantSize(pages);
  const found: FoundFootnote[] = [];
  const out = pages.map(page => {
    const region = footnoteLines(page, body);
    if (!region.length) return page;
    const notes = groupNotes(region);
    const regionSet = new Set(region);
    let lines = page.lines.filter(line => !regionSet.has(line));
    const taken = new Set<DocxRun>();
    const converted: FoundFootnote[] = [];
    for (const note of notes) {
      const reference = referenceIn(lines, note.mark, taken);
      if (!reference) continue;
      const id = found.length + converted.length + 1;
      taken.add(reference.run);
      const marked: DocxRun = { ...reference.run, text: '', footnoteId: id };
      const runs = (reference.line.runs ?? []).map(run => (run === reference.run ? marked : run));
      const replaced: DocxSourceLine = { ...reference.line, runs };
      lines = lines.map(line => (line === reference.line ? replaced : line));
      taken.add(marked);
      converted.push({ id, mark: note.mark, lines: note.lines });
    }
    if (!converted.length) return page;
    const used = new Set(converted.flatMap(note => note.lines));
    const restored = region.filter(line => !used.has(line));
    found.push(...converted);
    const top = Math.min(...converted.flatMap(note => note.lines.map(line => line.y)));
    return { ...page, lines: [...lines, ...restored], shapes: page.shapes?.filter(shape => !isSeparator(shape, page, top)) };
  });
  return { pages: out, footnotes: found };
}

function isSeparator(shape: DocxShape, page: DocxSourcePage, top: number): boolean {
  const thin = shape.line ? shape.height <= 0.5 : shape.height <= 2.5 && !!shape.fill;
  return thin && shape.width <= page.width * SEPARATOR_SHARE && shape.y < top && top - shape.y <= SEPARATOR_REACH;
}

/** The footnote's paragraphs: its mark leaves the first line's text and Word numbers the note itself. */
export function footnoteOf(
  note: FoundFootnote,
  paragraphsOf: (lines: readonly DocxSourceLine[], frame: DocxFrame) => DocxParagraph[],
  frame: DocxFrame
): DocxFootnote {
  const own: DocxFrame = { ...frame, top: note.lines[0].y, bottom: note.lines[note.lines.length - 1].y + note.lines[note.lines.length - 1].height };
  const paragraphs = paragraphsOf(note.lines, own).map((p, index): DocxParagraph => {
    const plain: DocxParagraph = p.list ? ({ ...p, ...p.list.fallback, list: undefined } as DocxParagraph) : p;
    const base: DocxParagraph = { ...plain, spaceBefore: 0, pageBreakBefore: false, top: undefined, align: 'left', indent: 0, firstLine: 0 };
    if (index > 0 || !base.runs) return base;
    const size = base.runs[0]?.size ?? base.size;
    const stripped = withoutMarker(base.runs, note.mark.length);
    const mark: DocxParagraphRun = { text: '', size, footnoteMark: true };
    const space: DocxParagraphRun = { ...(stripped[0] ?? { size }), text: ' ' };
    const runs = [mark, space, ...stripped];
    return { ...base, runs, text: runs.map(run => run.text).join('') };
  });
  return { id: note.id, paragraphs };
}

/** word/footnotes.xml: the two separator notes Word expects and the document's footnotes. */
export function footnotesXml(footnotes: readonly DocxFootnote[]): string {
  const separators = [
    ['-1', 'separator'],
    ['0', 'continuationSeparator'],
  ]
    .map(([id, type]) => `<w:footnote w:type="${type}" w:id="${id}"><w:p><w:r><w:${type}/></w:r></w:p></w:footnote>`)
    .join('');
  const notes = footnotes
    .map(note => `<w:footnote w:id="${note.id}">${note.paragraphs.map(p => paragraphXml(p)).join('')}</w:footnote>`)
    .join('');
  return `${HEAD}<w:footnotes ${ROOT_NS}>${separators}${notes}</w:footnotes>`;
}
