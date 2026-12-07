import type { PdfPage } from '../page';
import type { PageText } from './content-text.types';

export interface TextCacheLimits {
  /** Pages kept per document. Default 10,000. */
  pages: number;
  /** Glyphs kept per document, all pages together. Default 2,000,000. */
  glyphs: number;
}

export interface TextCacheEntry {
  readonly text: PageText;
  readonly key: readonly unknown[];
  readonly glyphs: number;
}

export interface DocumentCache {
  readonly entries: Map<PdfPage, TextCacheEntry>;
  glyphs: number;
}
