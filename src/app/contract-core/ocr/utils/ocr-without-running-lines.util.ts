import type { OcrPageResult } from '../models/ocr-page-result.model';
import { runningLines } from './ocr-running-lines.util';

/**
 * The pages without their repeated headers and footers, so a long document does not carry the
 * same title or page number on every page. The first occurrence of each is kept. O(total lines).
 */
export function withoutRunningLines(pages: readonly OcrPageResult[]): OcrPageResult[] {
  const repeated = new Set(runningLines(pages).flatMap(item => item.lines.slice(1)));
  if (!repeated.size) return pages.slice();
  return pages.map(page => ({ ...page, lines: page.lines.filter(line => !repeated.has(line)) }));
}
