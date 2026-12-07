import { bookletOrder, type BindingEdge } from '@contract-core/pdf-library/impose';
import type { BookletSidePreview } from '../../types/booklet.types';

/** The sides of a booklet of `pageCount` pages in printing order, with 1-based page numbers. */
export function bookletSides(pageCount: number, binding: BindingEdge): BookletSidePreview[] {
  if (pageCount < 1) return [];
  const shown = (page: number | null): number | null => (page === null ? null : page + 1);
  return bookletOrder(pageCount, binding).map(side => ({
    sheet: side.sheet + 1,
    side: side.side,
    left: shown(side.left),
    right: shown(side.right),
  }));
}
