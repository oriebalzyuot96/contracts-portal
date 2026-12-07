import { BOOK_BASE_SIZE, BOOK_PAGE_CHARS, BOOK_PAGE_CHARS_MAX, BOOK_PAGE_CHARS_MIN } from '../core/constants/book-reader.constants';
import { BookBlock, BookPage } from '../core/models/book-reader.models';
import { speechChunks } from './read-aloud-text';

/** How many characters a page holds at a text size: larger text leaves room for fewer. */
export function bookPageChars(size: number): number {
  const scale = (BOOK_BASE_SIZE / Math.max(size, 1)) ** 2;
  return Math.min(BOOK_PAGE_CHARS_MAX, Math.max(BOOK_PAGE_CHARS_MIN, Math.round(BOOK_PAGE_CHARS * scale)));
}

/**
 * The paragraphs cut into book pages of about `budget` characters. A paragraph moves whole to the
 * next page when it fits there, and is cut at sentence ends only when it is longer than a page.
 */
export function paginateBook(paragraphs: readonly { text: string; rtl: boolean }[], budget: number): BookPage[] {
  const pages: BookPage[] = [];
  let blocks: BookBlock[] = [];
  let used = 0;
  const flush = () => {
    if (blocks.length) pages.push({ blocks });
    blocks = [];
    used = 0;
  };
  for (const paragraph of paragraphs) {
    const text = paragraph.text.trim();
    if (!text) continue;
    if (text.length > budget) {
      flush();
      speechChunks(text, budget).forEach((piece, index) => {
        if (used + piece.length > budget) flush();
        blocks.push({ text: piece, rtl: paragraph.rtl, continued: index > 0 });
        used += piece.length;
      });
      continue;
    }
    if (used + text.length > budget) flush();
    blocks.push({ text, rtl: paragraph.rtl, continued: false });
    used += text.length;
  }
  flush();
  return pages;
}
