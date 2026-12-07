import type { PdfDocument } from '../document';
import type { PartNameSource } from '../enums/split-part-name-source.enum';
import type { SplitSkipReason } from '../enums/split-skip-reason.enum';

export interface SplitByBookmarksOptions {
  /** Outline level that starts parts: 1 (default) for top-level bookmarks, 2 for their children, ... */
  level?: number;
  nameFrom?: PartNameSource;
  /** Name of the part holding the pages before the first bookmark. Default `Front matter`. */
  frontMatterName?: string;
}

export interface SplitPart {
  /** File name without extension, safe on Windows, macOS and Linux (Arabic kept). */
  name: string;
  /** `name` with `.pdf`. */
  fileName: string;
  /** The bookmark title as written (the front matter name for front matter). */
  title: string;
  /** Titles of every bookmark at the split level that starts on this part's first page. */
  titles: string[];
  /** 0-based first page of the source. */
  firstPage: number;
  /** 0-based last page of the source (inclusive). */
  lastPage: number;
  frontMatter: boolean;
  doc: PdfDocument;
}

export interface SplitSkipped {
  title: string;
  reason: SplitSkipReason;
}

export interface SplitResult {
  parts: SplitPart[];
  /** Bookmarks at the split level that did not start a part. */
  skipped: SplitSkipped[];
}
