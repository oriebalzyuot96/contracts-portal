import { InjectionToken } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library/document';
import { PdfEncryptedError } from '@contract-core/pdf-library/errors';
import { readOutline } from '@contract-core/pdf-library/interactive/outlines';
import type { OutlineItem } from '@contract-core/pdf-library/types/interactive-outlines.types';
import { splitByBookmarks, type SplitResult } from '@contract-core/pdf-library/split';
import { SplitBlockReason } from '../../enums/split-bookmarks-split-block-reason.enum';
import type { SplitLibrary, SplitRequest, SplitSourceFacts } from '../../types/split-bookmarks.types';
import { zipFiles } from './split-zip';

/** How many levels deep an outline goes; 0 for none. */
export function outlineDepth(items: readonly OutlineItem[]): number {
  return items.reduce((deepest, item) => Math.max(deepest, 1 + outlineDepth(item.children)), 0);
}

async function open(bytes: Uint8Array): Promise<PdfDocument> {
  const doc = await PdfDocument.load(bytes, { updateMetadata: false });
  if (doc.isEncrypted) throw new PdfEncryptedError();
  return doc;
}

async function inspect(bytes: Uint8Array): Promise<SplitSourceFacts> {
  let doc: PdfDocument;
  try {
    doc = await PdfDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const blocked =
      error instanceof PdfEncryptedError ? SplitBlockReason.Protected : SplitBlockReason.Unreadable;
    return { pageCount: 0, depth: 0, blocked, signed: false };
  }
  let depth = 0;
  try {
    depth = outlineDepth(readOutline(doc).items);
  } catch {
    depth = 0;
  }
  return {
    pageCount: doc.getPageCount(),
    depth,
    blocked: doc.isEncrypted ? SplitBlockReason.Protected : null,
    signed: doc.isSigned(),
  };
}

async function split(bytes: Uint8Array, request: SplitRequest): Promise<SplitResult> {
  return splitByBookmarks(await open(bytes), {
    level: request.level,
    nameFrom: request.nameFrom,
    frontMatterName: request.frontMatterName,
  });
}

/** The split calls of `core/pdf/split`, over a file's bytes, and the vendored zip library. */
export const LIBRARY_SPLIT: SplitLibrary = {
  inspect,
  split,
  save: part => part.doc.save(),
  zip: zipFiles,
};

export const SPLIT_LIBRARY = new InjectionToken<SplitLibrary>('SPLIT_LIBRARY', {
  providedIn: 'root',
  factory: () => LIBRARY_SPLIT,
});
