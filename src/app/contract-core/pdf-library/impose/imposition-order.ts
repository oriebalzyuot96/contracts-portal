/** Saddle-stitch imposition order: which pages share each side of each folded sheet. */
import { BindingEdge } from '../enums/impose-binding-edge.enum';
import { SheetSide } from '../enums/impose-sheet-side.enum';
import type { BookletSide } from '../types/impose-booklet.types';

/** `pageCount` rounded up to a multiple of 4 (at least 4): the pages a booklet prints. */
export function paddedPageCount(pageCount: number): number {
  return Math.max(4, Math.ceil(pageCount / 4) * 4);
}

/**
 * The sides of a booklet of `pageCount` pages in printing order: sheet 1 front, sheet 1 back,
 * sheet 2 front, ... For left binding the halves read n|1, 2|n-1, n-2|3, 4|n-3 and so on (1-based);
 * right binding mirrors every side. Pages past the end are blanks (null).
 */
export function bookletOrder(
  pageCount: number,
  binding: BindingEdge = BindingEdge.Left
): BookletSide[] {
  const total = paddedPageCount(pageCount);
  const page = (oneBased: number) => (oneBased <= pageCount ? oneBased - 1 : null);
  const sides: BookletSide[] = [];
  for (let sheet = 0; sheet < total / 4; sheet++) {
    const pairs: [SheetSide, number, number][] = [
      [SheetSide.Front, total - 2 * sheet, 2 * sheet + 1],
      [SheetSide.Back, 2 * sheet + 2, total - 2 * sheet - 1],
    ];
    for (const [side, left, right] of pairs) {
      const [l, r] = binding === BindingEdge.Right ? [right, left] : [left, right];
      sides.push({ sheet, side, left: page(l), right: page(r) });
    }
  }
  return sides;
}
