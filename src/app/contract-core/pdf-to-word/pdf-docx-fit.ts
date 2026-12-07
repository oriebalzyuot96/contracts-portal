import type { DocxParagraph, DocxTableCell } from './pdf-docx.types';

const squash = (text: string): string => text.replace(/[\sـ]+/g, '');
const KEY_LENGTH = 10;

export interface LayoutStats {
  /** The text of each page, white space left out. */
  readonly texts: string[];
  /** How many lines the layout drew. */
  readonly lines: number;
  /** The lines drawn, page by page: where each starts down the page, in points, and what it starts with. */
  readonly drawn: readonly (readonly { readonly y: number; readonly key: string; readonly tail: string }[])[];
}

const PX_TO_POINTS = 0.75;
const LINE_KEY = 8;

/** The text of each page of the Word editor's own layout of a .docx, white space left out; null when it cannot be laid out. */
export async function layoutPageTexts(bytes: Uint8Array): Promise<string[] | null> {
  return (await layoutStats(bytes))?.texts ?? null;
}

/** The pages' text and the line count of the Word editor's own layout of a .docx; null when it cannot be laid out. */
export async function layoutStats(bytes: Uint8Array): Promise<LayoutStats | null> {
  try {
    const [{ DocxDocument }, { LayoutEngine }, { segText }] = await Promise.all([
      import('../word/engine/document'),
      import('../word/engine/layout'),
      import('../word/engine/pdf-text-export/line-items'),
    ]);
    const doc = await DocxDocument.open(bytes);
    try {
      let lines = 0;
      const drawn: { y: number; key: string; tail: string }[][] = [];
      const texts = new LayoutEngine(doc).layout().pages.map(page => {
        const onPage: { y: number; key: string; tail: string }[] = [];
        drawn.push(onPage);
        return squash(
          page.draws
            .map(draw => {
              if (draw.t !== 'line') return '';
              const text = draw.line.segs.filter(s => s.kind !== 'tab' && s.kind !== 'image' && !s.xe).map(s => segText(s)).join('');
              if (text.trim()) {
                lines++;
                onPage.push({ y: draw.y * PX_TO_POINTS, key: squash(text).slice(0, LINE_KEY), tail: squash(text).slice(-LINE_KEY) });
              }
              return text;
            })
            .join('')
        );
      });
      return { texts, lines, drawn };
    } finally {
      doc.dispose();
    }
  } catch {
    return null;
  }
}

const median = (values: number[]): number => (values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0);

/**
 * How far the layout lets the lines drift from where the PDF had them: per page, the median of how
 * much each line's offset from its source line differs from the page's usual offset, averaged over
 * the pages. A steady offset costs nothing; paragraphs that wrap differently make it grow.
 */
export function driftOf(stats: LayoutStats, sourcePages: readonly (readonly { text: string; y: number }[])[]): number {
  return driftOfKeyed(stats, sourceLineKeys(sourcePages));
}

export interface SourceLineKey {
  readonly y: number;
  readonly key: string;
  readonly tail: string;
}

/** Each source line's start and end, white space left out, for `driftOfKeyed`; lines with no text are left out. */
export function sourceLineKeys(sourcePages: readonly (readonly { text: string; y: number }[])[]): SourceLineKey[][] {
  return sourcePages.map(lines =>
    lines.flatMap(line => {
      const whole = squash(line.text);
      const key = whole.slice(0, LINE_KEY);
      return key ? [{ y: line.y, key, tail: whole.slice(-LINE_KEY) }] : [];
    })
  );
}

/** `driftOf` with the source lines' keys worked out once, for scoring several layouts of the same pages. */
export function driftOfKeyed(stats: LayoutStats, sourcePages: readonly (readonly SourceLineKey[])[]): number {
  const drifts: number[] = [];
  sourcePages.forEach((lines, index) => {
    const drawn = stats.drawn[index] ?? [];
    const byText = new Map<string, number[]>();
    const remember = (text: string, at: number): void => {
      const list = byText.get(text);
      if (!list) byText.set(text, [at]);
      else if (list[list.length - 1] !== at) list.push(at);
    };
    drawn.forEach((d, at) => {
      remember(d.key, at);
      remember(d.tail, at);
    });
    const offsets: number[] = [];
    for (const line of lines) {
      let near = -1;
      let nearDistance = Infinity;
      for (const text of line.tail === line.key ? [line.key] : [line.key, line.tail])
        for (const at of byText.get(text) ?? []) {
          const distance = Math.abs(drawn[at].y - line.y);
          if (distance < nearDistance || (distance === nearDistance && at < near)) {
            near = at;
            nearDistance = distance;
          }
        }
      if (near >= 0) offsets.push(drawn[near].y - line.y);
    }
    if (offsets.length < 3) return;
    const usual = median(offsets);
    drifts.push(median(offsets.map(offset => Math.abs(offset - usual))));
  });
  return drifts.length ? drifts.reduce((sum, d) => sum + d, 0) / drifts.length : 0;
}

/** What a source page starts with, to find the layout page it starts on. */
export const pageKey = (text: string): string => squash(text).slice(0, KEY_LENGTH);

/**
 * The source pages that run over onto further layout pages: each source page starts with a page
 * break, so a page whose start is followed by more than one layout page before the next source
 * page's start holds more than it can.
 */
export function overflowingPages(layoutTexts: readonly string[], keys: readonly string[]): number[] {
  return overflowSpans(layoutTexts, keys).map(span => span.page);
}

interface OverflowSpan {
  /** The source page. */
  readonly page: number;
  /** The layout page it starts on, and the layout page the next source page starts on. */
  readonly start: number;
  readonly next: number;
}

function overflowSpans(layoutTexts: readonly string[], keys: readonly string[]): OverflowSpan[] {
  const starts: (number | null)[] = [];
  let from = 0;
  keys.forEach(key => {
    let found: number | null = null;
    if (key) for (let j = from; j < layoutTexts.length && found === null; j++) if (layoutTexts[j].includes(key)) found = j;
    starts.push(found);
    if (found !== null) from = found + 1;
  });
  const out: OverflowSpan[] = [];
  starts.forEach((start, page) => {
    const next = page + 1 < starts.length ? starts[page + 1] : layoutTexts.length;
    if (start === null || next === null) return;
    if (next - start > 1) out.push({ page, start, next });
  });
  return out;
}

/**
 * For each overflowing source page, the share of its drawn lines that stayed on the layout page it
 * starts on: about how far its spacing must shrink for it to fit, so fitting can jump there instead
 * of creeping down in small steps; 1 when no lines were drawn to tell.
 */
export function overflowShares(stats: LayoutStats, keys: readonly string[]): Map<number, number> {
  const shares = new Map<number, number>();
  for (const { page, start, next } of overflowSpans(stats.texts, keys)) {
    let total = 0;
    for (let at = start; at < next; at++) total += stats.drawn[at]?.length ?? 0;
    const kept = stats.drawn[start]?.length ?? 0;
    shares.set(page, total > 0 && kept > 0 ? kept / total : 1);
  }
  return shares;
}

function scaledCell(cell: DocxTableCell, factor: number): DocxTableCell {
  return { ...cell, paragraphs: scaleParagraphs(cell.paragraphs, factor) };
}

/** The paragraphs with the space above them, their exact line heights and their table rows shrunk by a factor. */
export function scaleParagraphs(paragraphs: readonly DocxParagraph[], factor: number): DocxParagraph[] {
  return paragraphs.map(p => ({
    ...p,
    spaceBefore: p.spaceBefore * factor,
    lineHeight: p.lineHeight ? Math.max(p.size, p.lineHeight * factor) : p.lineHeight,
    table: p.table
      ? { ...p.table, rows: p.table.rows.map(row => ({ ...row, height: row.height * factor, cells: row.cells.map(cell => scaledCell(cell, factor)) })) }
      : undefined,
  }));
}
