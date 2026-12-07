import type { PDFDocumentProxy } from 'pdfjs-dist';
import { buildPdfjsGetDocumentBase } from 'src/app/core/helpers/pdfjs-document-params';
import { loadPdfjs } from 'src/app/core/helpers/pdfjs-loader';
import { PdfImportFailure } from '../pdf-editor/enums/pdf-import-failure.enum';
import { PdfImportError } from '../pdf-editor/pdf-import-error';
import { PDF_IMPORT_MAX_BYTES } from '../pdf-editor/constants/import-error.constants';
import { CONVERT_PDFJS_PAGE_BATCH, MAX_CONVERT_PAGES } from './constants';
import { withTextBoxes } from './pdf-docx-boxes';
import { withRuledTables } from './pdf-docx-ruled';
import { rotatedRunsFromContent } from './pdf-docx-rotated';
import type { DocxRotatedText, DocxSourcePage } from './pdf-docx.types';
import type { WordConvertProgress } from './types/word-convert-progress.types';
import { summarizePdfWordPages, type PdfToWordSummary } from './pdf-to-word-summary.util';
import { runWidth } from '../pdf-editor/pdf-text-edit';
import { type PageTextItem } from '../pdf-editor/models/text-edit-page-text-item.model';

const HEADER_WINDOW = 1024;
const PDF_MAGIC = '%PDF-';

/** A PDF opened for reading its text, page by page, without the PDF editor. */
export interface PdfPageReader {
  readonly pageCount: number;
  pageSize(page: number): { width: number; height: number } | null;
  pageItems(page: number): Promise<PageTextItem[]>;
  /** The text of a page that is turned off the horizontal. */
  pageRotated?(page: number): Promise<DocxRotatedText[]>;
  destroy(): Promise<void> | void;
}

export type PdfReaderOpener = (bytes: Uint8Array) => Promise<PdfPageReader>;

/** Whether the bytes start like a PDF file (the marker may follow a few bytes of padding). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, HEADER_WINDOW)));
  return head.includes(PDF_MAGIC);
}

export function assertImportablePdf(bytes: Uint8Array): void {
  if (bytes.length > PDF_IMPORT_MAX_BYTES) throw new PdfImportError(PdfImportFailure.TooLarge);
  if (!looksLikePdf(bytes)) throw new PdfImportError(PdfImportFailure.NotPdf);
}

interface RawTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  fontName?: string;
  dir?: string;
}

/** The horizontal text runs of a pdf.js text content in shown-page points, top-left origin. */
export function textRunsFromContent(
  items: readonly unknown[],
  styles: Record<string, { fontFamily?: string; ascent?: number; descent?: number }>,
  transform: readonly number[]
): PageTextItem[] {
  const m = transform;
  const runs: PageTextItem[] = [];
  for (const raw of items) {
    const item = raw as RawTextItem;
    if (typeof item.str !== 'string' || !item.str.trim() || !item.transform) continue;
    const t = item.transform;
    const a = m[0] * t[0] + m[2] * t[1];
    const b = m[1] * t[0] + m[3] * t[1];
    const c = m[0] * t[2] + m[2] * t[3];
    const d = m[1] * t[2] + m[3] * t[3];
    const e = m[0] * t[4] + m[2] * t[5] + m[4];
    const f = m[1] * t[4] + m[3] * t[5] + m[5];
    if (Math.abs(b) > 0.01 * Math.abs(a) || a <= 0) continue;
    const size = Math.hypot(c, d);
    const style = styles[item.fontName ?? ''] ?? {};
    const ascent = style.ascent && style.ascent > 0 ? style.ascent : 0.8;
    const descent = style.descent && style.descent < 0 ? style.descent : -0.2;
    runs.push({
      text: item.str,
      x: e,
      y: f - size * ascent,
      width: runWidth((item.width ?? 0) * (a / Math.hypot(t[0], t[1]) || 1), item.str, size),
      height: size * (ascent - descent),
      size,
      family: style.fontFamily ?? 'sans-serif',
      dir: item.dir === 'rtl' ? 'rtl' : 'ltr',
    });
  }
  return runs;
}

function failureOf(err: unknown): PdfImportError {
  if (err instanceof PdfImportError) return err;
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'PasswordException') return new PdfImportError(PdfImportFailure.Encrypted, err);
  if (name === 'InvalidPDFException' || name === 'FormatError')
    return new PdfImportError(PdfImportFailure.NotPdf, err);
  return new PdfImportError(PdfImportFailure.Failed, err);
}

/** Opens the bytes with pdf.js; the copy keeps the caller's bytes, which pdf.js would take over. */
export const openWithPdfjs: PdfReaderOpener = async bytes => {
  const pdfjsLib = await loadPdfjs();
  let document: PDFDocumentProxy;
  try {
    document = await pdfjsLib.getDocument({
      ...buildPdfjsGetDocumentBase(false),
      data: bytes.slice(),
    }).promise;
  } catch (err) {
    throw failureOf(err);
  }
  if (document.numPages > MAX_CONVERT_PAGES) throw new PdfImportError(PdfImportFailure.TooLarge);
  const sizes: ({ width: number; height: number } | null)[] = new Array(document.numPages);
  for (let start = 0; start < document.numPages; start += CONVERT_PDFJS_PAGE_BATCH) {
    const end = Math.min(start + CONVERT_PDFJS_PAGE_BATCH, document.numPages);
    await Promise.all(
      Array.from({ length: end - start }, (_, offset) => start + offset).map(async index => {
        const viewport = (await document.getPage(index + 1)).getViewport({ scale: 1 });
        sizes[index] = { width: viewport.width, height: viewport.height };
      })
    );
  }
  const textOfPage = new Map<
    number,
    Promise<{ items: PageTextItem[]; rotated: ReturnType<typeof rotatedRunsFromContent> }>
  >();
  const readText = (page: number) => {
    let job = textOfPage.get(page);
    if (!job) {
      job = (async () => {
        const shown = await document.getPage(page + 1);
        const viewport = shown.getViewport({ scale: 1 });
        const content = await shown.getTextContent();
        const styles = content.styles as Record<string, { fontFamily?: string }>;
        return {
          items: textRunsFromContent(content.items, styles, viewport.transform),
          rotated: rotatedRunsFromContent(content.items, viewport.transform),
        };
      })();
      textOfPage.set(page, job);
    }
    return job;
  };
  return {
    pageCount: document.numPages,
    pageSize: page => sizes[page] ?? null,
    pageItems: async page => (await readText(page)).items,
    pageRotated: async page => (await readText(page)).rotated,
    destroy: () => document.loadingTask.destroy(),
  };
};

/**
 * The pages of a PDF file as the Word copy reads them: styled lines and, for short documents, a
 * picture of each page's graphics. Throws a `PdfImportError` for a file that cannot be imported.
 */
export async function readPdfWordPages(
  bytes: Uint8Array,
  open: PdfReaderOpener = openWithPdfjs,
  onProgress?: WordConvertProgress
): Promise<DocxSourcePage[]> {
  assertImportablePdf(bytes);
  let reader: PdfPageReader;
  try {
    reader = await open(bytes);
  } catch (err) {
    throw failureOf(err);
  }
  try {
    const { wordPagesFromPdf } = await import('./pdf-docx-source');
    return await wordPagesFromPdf(
      {
        bytes,
        pageCount: reader.pageCount,
        pageSize: page => reader.pageSize(page),
        pageItems: page => reader.pageItems(page),
        pageRotated: reader.pageRotated
          ? page => (reader.pageRotated as (p: number) => Promise<DocxRotatedText[]>)(page)
          : undefined,
      },
      { onProgress }
    );
  } catch (err) {
    throw failureOf(err);
  } finally {
    await Promise.resolve(reader.destroy()).catch(() => undefined);
  }
}

export interface PdfToWordResult {
  readonly bytes: Uint8Array;
  readonly summary: PdfToWordSummary;
}

/** The .docx bytes of a PDF's text and page graphics, made in the browser. */
export async function pdfToWordDocx(
  bytes: Uint8Array,
  open: PdfReaderOpener = openWithPdfjs,
  onProgress?: WordConvertProgress
): Promise<Uint8Array> {
  return (await pdfToWordDocxDetailed(bytes, open, onProgress)).bytes;
}

/** Same as `pdfToWordDocx` with page/line/table counts for QA on complex PDFs. */
export async function pdfToWordDocxDetailed(
  bytes: Uint8Array,
  open: PdfReaderOpener = openWithPdfjs,
  onProgress?: WordConvertProgress
): Promise<PdfToWordResult> {
  const pages = await readPdfWordPages(bytes, open, onProgress);
  if (!pages.some(page => page.lines.length)) throw new PdfImportError(PdfImportFailure.NoText);
  const summary = summarizePdfWordPages(pages.map(page => withTextBoxes(withRuledTables(page))));
  try {
    const { pdfPagesToDocx } = await import('./pdf-docx');
    const docx = await pdfPagesToDocx(pages);
    return { bytes: docx, summary };
  } catch (err) {
    throw failureOf(err);
  }
}
