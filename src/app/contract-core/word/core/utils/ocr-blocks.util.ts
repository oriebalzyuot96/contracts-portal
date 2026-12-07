import { OcrDirection } from '../../../ocr/enums/ocr-direction.enum';
import type { OcrLine } from '../../../ocr/models/ocr-line.model';
import type { OcrPageResult } from '../../../ocr/models/ocr-page-result.model';
import { newParagraph, type Paragraph } from '../../engine/model';
import { make, withProp } from '../../engine/xml';
import { CODE_FONT, PARAGRAPH_GAP } from '../constants/ocr-blocks.constants';

const codeFont = () => withProp(null, 'rPr', 'rFonts', make('rFonts', { ascii: CODE_FONT, hAnsi: CODE_FONT, cs: CODE_FONT, eastAsia: CODE_FONT }));

function medianHeight(lines: readonly OcrLine[]): number {
  const heights = lines.map(line => line.box.height).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] ?? 0;
}

function paragraphOf(lines: readonly OcrLine[]): Paragraph {
  const rightToLeft = lines[0].direction === OcrDirection.RightToLeft;
  const paragraph = newParagraph(rightToLeft ? withProp(null, 'pPr', 'bidi', make('bidi')) : null);
  lines.forEach((line, index) => {
    if (index > 0) paragraph.inlines.push({ kind: 'break', breakType: 'line', rPr: null, wrap: null });
    paragraph.inlines.push({ kind: 'text', text: line.text, rPr: line.code ? codeFont() : null, wrap: null });
  });
  return paragraph;
}

/**
 * Turns recognised pages into plain paragraphs: lines that follow each other closely and read the
 * same way share one paragraph, each line keeping its own line break, and each right-to-left
 * paragraph is marked so it reads from the right. Tables come across as paragraphs. One pass over the lines.
 */
export function ocrParagraphs(pages: readonly OcrPageResult[]): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const page of pages) {
    const limit = medianHeight(page.lines) * PARAGRAPH_GAP;
    let current: OcrLine[] = [];
    for (const line of page.lines) {
      const previous = current[current.length - 1];
      const breaks =
        !!previous &&
        (previous.direction !== line.direction ||
          previous.code !== line.code ||
          line.box.y - (previous.box.y + previous.box.height) > limit);
      if (breaks) {
        paragraphs.push(paragraphOf(current));
        current = [];
      }
      current.push(line);
    }
    if (current.length) paragraphs.push(paragraphOf(current));
  }
  return paragraphs;
}
