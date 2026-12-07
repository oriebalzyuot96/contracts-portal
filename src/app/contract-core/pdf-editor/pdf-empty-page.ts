import type { PdfSize } from './models/geometry-pdf-size.model';
import type { TextStyle } from './models/text-edit-text-style.model';
import type { EmptyPagePreset } from './types/empty-page-preset.types';

const MARGIN = 56;
const HEADING_SIZE = 22;

/**
 * Where a text preset starts on a page and what it looks like: a heading near the top in larger
 * bold type, a paragraph below the top margin in the last style used. The caret lands in the new
 * box, so nothing is typed for the person.
 */
export function presetStart(
  preset: Exclude<EmptyPagePreset, 'table'>,
  page: PdfSize
): { at: { x: number; y: number }; style: Partial<TextStyle> } {
  const at = { x: Math.min(MARGIN, page.width / 4), y: Math.min(MARGIN, page.height / 6) };
  if (preset === 'heading') {
    return { at, style: { size: HEADING_SIZE, bold: true } };
  }
  return { at: { ...at, y: at.y + HEADING_SIZE * 2 } , style: {} };
}
