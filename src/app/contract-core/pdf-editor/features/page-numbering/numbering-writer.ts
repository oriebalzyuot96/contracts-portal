import { PdfDocument, SaveMode } from '@contract-core/pdf-library';
import {
  readOutline,
  readPageLabelRanges,
  setOutline,
  setPageLabels,
} from '@contract-core/pdf-library/interactive';
import type { LabelRow, TocEntry } from '../../types/page-numbering.types';
import { rangesFromRows, rowsFromRanges } from './page-labels.util';
import { entriesFromOutline, outlineFromEntries } from './toc.util';
import type { DocumentNumbering } from '../../models/page-numbering-document-numbering.model';
export async function readNumbering(bytes: Uint8Array): Promise<DocumentNumbering> {
  const doc = await PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const outline = readOutline(doc);
  return {
    pageCount: doc.getPageCount(),
    labels: rowsFromRanges(readPageLabelRanges(doc).ranges),
    toc: entriesFromOutline(outline.items),
    tocTruncated: outline.truncated,
  };
}

/** The document with its page labels replaced by the rows. */
export async function writePageLabels(
  bytes: Uint8Array,
  rows: readonly LabelRow[],
  allowBreakingSignatures = false
): Promise<Uint8Array> {
  const doc = await PdfDocument.load(bytes);
  setPageLabels(doc, rangesFromRows(rows));
  return doc.save({ mode: SaveMode.Auto, allowBreakingSignatures });
}

/** The document with its bookmarks replaced by the entries (none removes the outline). */
export async function writeToc(
  bytes: Uint8Array,
  entries: readonly TocEntry[],
  allowBreakingSignatures = false
): Promise<Uint8Array> {
  const doc = await PdfDocument.load(bytes);
  setOutline(doc, outlineFromEntries(entries));
  return doc.save({ mode: SaveMode.Auto, allowBreakingSignatures });
}
