/**
 * PDF export of the editor's pages. `documentToPdf` draws the printed layout as real text (selectable,
 * searchable, tagged, with embedded subset fonts; see pdf-text-export/); `pagesToPdf` draws one
 * picture per page, as the browser shows it, and is what the text export falls back to for a page
 * whose characters no bundled font has, or for the whole document on request.
 */
import { layoutToPdf, picturesToPdf } from './pdf-text-export/write-pdf';
import type {
  ExportFrame,
  ExportPage,
  PdfMeta,
  TextExportOptions,
  TextExportResult,
  TextExportSource,
} from './pdf-text-export/pdf-text-export.types';

export type { ExportFrame, ExportPage, TextExportResult, TextExportSource };
export {
  FallbackReason,
  FontFace,
  ImageQuality,
  MissingGlyphAction,
  PdfComments,
  PdfaLevel,
  PdfRenderMode,
} from './pdf-text-export/pdf-text-export.enum';
export { FONT_TABLE } from './pdf-text-export/font-map';
export { placeComments } from './pdf-text-export/pdf-extras';

/** Arabic when most letters are Arabic, else English. */
function guessLanguage(text: string): string {
  const arabic = (text.match(/[\u{600}-\u{6ff}]/gu) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic >= latin && arabic > 0 ? 'ar' : 'en';
}

/**
 * The pages as a PDF, one picture per page at the page's real size. The text is drawn as pixels:
 * it looks like the editor and prints sharp, but cannot be selected or searched; each page's text
 * is its Figure's alternative, so screen readers still read it.
 */
export async function pagesToPdf(
  pages: ExportPage[],
  frame: ExportFrame,
  meta: PdfMeta,
  onProgress?: (done: number, total: number) => void
): Promise<Uint8Array> {
  const text = pages.map(p => p.el.textContent ?? '').join(' ');
  return picturesToPdf(
    pages,
    frame,
    { ...meta, lang: meta.lang ?? guessLanguage(text) },
    onProgress
  );
}

/** The pages as a PDF of text drawn from the editor's layout, with a report of what fell back. */
export async function documentToPdf(
  source: TextExportSource,
  meta: PdfMeta,
  options: TextExportOptions = {}
): Promise<TextExportResult> {
  return layoutToPdf(source, meta, options);
}
