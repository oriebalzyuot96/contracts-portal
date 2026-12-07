import type { DocxSourcePage } from './pdf-docx.types';
import { layoutBlocks } from './pdf-docx-layout';
import { frameOf } from './pdf-docx-text-area';

export interface PdfToWordSummary {
  readonly pages: number;
  readonly lines: number;
  readonly pictures: number;
  readonly ruledTables: number;
  readonly layoutTables: number;
  readonly textBoxes: number;
  readonly hardBreakPages: number;
}

/** Tables the layout pass writes that were not already drawn with rules. */
function layoutTableCount(page: DocxSourcePage): number {
  const lines = page.lines.filter(line => line.text.trim());
  if (lines.length < 4) return 0;
  const ruled = (page.ruledTables ?? []).filter(table => !!table.lines?.length);
  return layoutBlocks(lines, frameOf([page]), page.width, ruled).filter(block => block.kind === 'grid' && block.layout === 'table').length;
}

/** Counts structure extracted from a PDF before DOCX layout (complex-doc diagnostics). */
export function summarizePdfWordPages(pages: readonly DocxSourcePage[]): PdfToWordSummary {
  let lines = 0;
  let pictures = 0;
  let ruledTables = 0;
  let layoutTables = 0;
  let textBoxes = 0;
  let hardBreakPages = 0;
  for (const page of pages) {
    lines += page.lines.length;
    pictures += page.pictures?.length ?? 0;
    ruledTables += page.ruledTables?.length ?? 0;
    layoutTables += layoutTableCount(page);
    textBoxes += page.textBoxes?.length ?? 0;
    if (page.hardBreaks) hardBreakPages++;
  }
  return { pages: pages.length, lines, pictures, ruledTables, layoutTables, textBoxes, hardBreakPages };
}