import type { LabelRow, TocEntry } from '../types/page-numbering.types';

/** What a document already has: its page labels and its bookmarks. */
export interface DocumentNumbering {
  readonly pageCount: number;
  readonly labels: LabelRow[];
  readonly toc: TocEntry[];
  /** The library cut the bookmark tree short (a cycle or a very large outline). */
  readonly tocTruncated: boolean;
}
