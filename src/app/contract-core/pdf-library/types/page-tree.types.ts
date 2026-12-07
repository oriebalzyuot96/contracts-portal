import type { PageTreeIssue } from '../enums/page-tree-issue.enum';
import type { PdfDict, PdfRef } from '../objects';

/** A leaf of the page tree as read: its reference and dictionary. */
export interface PageTreeLeaf {
  readonly ref: PdfRef;
  readonly node: PdfDict;
}

/** A /Kids entry that could not be read, so the page (or pages) it stood for are lost. */
export interface DroppedPageEntry {
  /** The object the entry pointed at; undefined for a direct object. */
  readonly objectNumber?: number;
  /** The page number (1-based) the entry held in the file's own page order. */
  readonly position: number;
  readonly issue: PageTreeIssue;
}

/** How the page tree read differs from what the file declares; null when they agree. */
export interface PageTreeRepair {
  /** The /Count of the root page node, when it has a usable one. */
  readonly declaredCount: number | undefined;
  /** Pages that could be read. */
  readonly readableCount: number;
  /** Entries that were dropped, in file order. */
  readonly dropped: readonly DroppedPageEntry[];
  /** Page numbers (1-based, in the file's order) that are lost, as far as the file tells. */
  readonly lostPages: readonly number[];
}

export interface PageTreeReading {
  readonly pages: readonly PageTreeLeaf[];
  readonly repair: PageTreeRepair | null;
}
