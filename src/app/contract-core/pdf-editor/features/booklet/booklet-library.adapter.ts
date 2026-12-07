import { InjectionToken } from '@angular/core';
import { extractText } from '@contract-core/pdf-library/content';
import { PdfDocument } from '@contract-core/pdf-library/document';
import { PdfEncryptedError } from '@contract-core/pdf-library/errors';
import { booklet } from '@contract-core/pdf-library/impose';
import { readOutline } from '@contract-core/pdf-library/interactive/outlines';
import type { OutlineItem } from '@contract-core/pdf-library/types/interactive-outlines.types';
import { PdfHexString, PdfString } from '@contract-core/pdf-library/objects';
import { BookletBlockReason } from '../../enums/booklet-block-reason.enum';
import { BookletRefusedError } from './booklet.error';
import type { BookletLibrary, BookletSettings, BookletSourceFacts } from '../../types/booklet.types';
import { documentReadsRightToLeft } from './document-direction.util';
import { BOOKLET_SHEET_POINTS } from '../../constants/booklet.constants';
const POINTS_PER_MM = 72 / 25.4;
/** Pages read to tell the script of a document that declares no language. */
const SAMPLE_PAGES = 2;

export function mmToPoints(mm: number): number {
  return mm * POINTS_PER_MM;
}

async function open(bytes: Uint8Array): Promise<PdfDocument> {
  try {
    return await PdfDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    throw new BookletRefusedError(
      error instanceof PdfEncryptedError
        ? BookletBlockReason.Protected
        : BookletBlockReason.Unreadable
    );
  }
}

function blockOf(doc: PdfDocument): BookletBlockReason | null {
  if (doc.isEncrypted) return BookletBlockReason.Protected;
  if (doc.isSigned()) return BookletBlockReason.Signed;
  return null;
}

function declaredLanguage(doc: PdfDocument): string | null {
  const value = doc.catalog.lookup('Lang');
  return value instanceof PdfString || value instanceof PdfHexString ? value.decodeText() : null;
}

function outlineTitles(items: readonly OutlineItem[]): string[] {
  return items.flatMap(item => [item.title, ...outlineTitles(item.children)]);
}

/** The title, the bookmark titles and the text of the first pages: enough to tell the script. */
function sampleText(doc: PdfDocument): string {
  const parts: string[] = [doc.getTitle() ?? ''];
  try {
    parts.push(...outlineTitles(readOutline(doc).items));
  } catch {
    // A damaged outline says nothing about the script; the page text still does.
  }
  const pages = Math.min(SAMPLE_PAGES, doc.getPageCount());
  for (let index = 0; index < pages; index++) {
    try {
      parts.push(extractText(doc.getPage(index)).text);
    } catch {
      // A page whose text cannot be read is left out of the sample.
    }
  }
  return parts.join('\n');
}

async function inspect(bytes: Uint8Array): Promise<BookletSourceFacts> {
  let doc: PdfDocument;
  try {
    doc = await open(bytes);
  } catch (error) {
    const reason =
      error instanceof BookletRefusedError ? error.reason : BookletBlockReason.Unreadable;
    return { pageCount: 0, blocked: reason, rightToLeft: null };
  }
  const blocked = blockOf(doc);
  return {
    pageCount: doc.getPageCount(),
    blocked,
    rightToLeft: blocked ? null : documentReadsRightToLeft(declaredLanguage(doc), sampleText(doc)),
  };
}

async function write(bytes: Uint8Array, settings: BookletSettings): Promise<Uint8Array> {
  const source = await open(bytes);
  const blocked = blockOf(source);
  if (blocked) throw new BookletRefusedError(blocked);
  const out = await booklet(source, {
    sheet: BOOKLET_SHEET_POINTS[settings.size],
    orientation: settings.orientation,
    binding: settings.binding,
    creep: mmToPoints(settings.creepMm),
    foldMarks: settings.foldMarks,
    cropMarks: settings.cropMarks,
  });
  const title = source.getTitle();
  if (title) out.setTitle(title);
  const language = declaredLanguage(source);
  if (language) out.setLanguage(language);
  return out.save();
}

/** The booklet calls of `core/pdf/impose`, over a file's bytes. */
export const LIBRARY_BOOKLET: BookletLibrary = { inspect, write };

export const BOOKLET_LIBRARY = new InjectionToken<BookletLibrary>('BOOKLET_LIBRARY', {
  providedIn: 'root',
  factory: () => LIBRARY_BOOKLET,
});
