import type { DocxParagraph, DocxSourceLine } from './pdf-docx.types';
import { rowsOf } from './pdf-docx-layout';

/** The exact line height the paragraph is written with: never below its font size. */
export function exactLineHeight(p: Pick<DocxParagraph, 'lineHeight' | 'size'>): number {
  return Math.max(p.lineHeight ?? 0, p.size);
}

/**
 * Where a line box of the given height starts so that the line's glyphs keep their place: Word and
 * the editor centre the text of an exact-height line in its box, so the box is centred on the PDF
 * line rather than starting at its top.
 */
export function lineBoxTop(line: Pick<DocxSourceLine, 'y' | 'height' | 'size'>, lineHeight: number): number {
  return line.y + line.height / 2 - Math.max(lineHeight, line.size) / 2;
}

/**
 * The lines top to bottom, and the pieces of one row left to right: pieces whose middles lie within
 * 40 % of the smaller font size are one row, whichever of them starts a little higher.
 */
export function readingOrder(lines: readonly DocxSourceLine[]): DocxSourceLine[] {
  return rowsOf(lines).flat();
}

/**
 * How far apart the lines of a paragraph are set. A piece in another font (a full stop, a row of
 * dots) sits higher or lower in its box than the letters around it and moves one edge of its line,
 * so the tops and the bottoms of neighbours are both measured and the middle of them all is taken.
 */
export function linePitch(lines: readonly Pick<DocxSourceLine, 'y' | 'height'>[]): number {
  const steps = lines
    .slice(1)
    .flatMap((line, index) => [line.y - lines[index].y, line.y + line.height - (lines[index].y + lines[index].height)])
    .sort((a, b) => a - b);
  if (!steps.length) return 0;
  return (steps[steps.length / 2 - 1] + steps[steps.length / 2]) / 2;
}

export function medianOf(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
