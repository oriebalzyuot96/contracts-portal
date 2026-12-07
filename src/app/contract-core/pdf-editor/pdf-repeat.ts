import type { PageListResult } from './types/repeat-page-list-result.types';

/**
 * Reads a page list as people type it, 1-based: "2, 4-6". Pages are returned 0-based, sorted and
 * without repeats, with `own` (the field's page, which already has it) left out.
 */
export function parsePageList(text: string, pageCount: number, own: number): PageListResult {
  const fail = (error: string): PageListResult => ({ pages: [], error });
  const parts = text
    .split(/[,،]/)
    .map(part => part.trim())
    .filter(Boolean);
  if (!parts.length) return fail('PDF_EDITOR_REPEAT_ERR_EMPTY');
  const pages = new Set<number>();
  for (const part of parts) {
    const match = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(part);
    if (!match) return fail('PDF_EDITOR_REPEAT_ERR_FORMAT');
    const from = Number(match[1]);
    const to = match[2] === undefined ? from : Number(match[2]);
    if (from < 1 || to < 1 || from > pageCount || to > pageCount) return fail('PDF_EDITOR_REPEAT_ERR_RANGE');
    for (let page = Math.min(from, to); page <= Math.max(from, to); page++) pages.add(page - 1);
  }
  pages.delete(own);
  if (!pages.size) return fail('PDF_EDITOR_REPEAT_ERR_ONLY_OWN');
  return { pages: [...pages].sort((a, b) => a - b), error: null };
}

/** Every page but the field's own, 0-based. */
export function otherPages(pageCount: number, own: number): number[] {
  return Array.from({ length: pageCount }, (_, page) => page).filter(page => page !== own);
}
