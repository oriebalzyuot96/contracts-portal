import { RotateScope } from './enums/rotate-scope.enum';
import { parsePageRange } from './features/editor-port/page-range.util';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PageEdit } from './types/page-ops-page-edit.types';
import type { PageSize } from './models/page-ops-page-size.model';
import type { RotateEdit } from './types/page-rotate-rotate-edit.types';
import { ROTATE_DEGREES } from './constants/page-rotate.constants';
import type { RotateChoice } from './models/page-rotate-rotate-choice.model';

const pageSets = new WeakMap<RotateEdit, ReadonlySet<number>>();

/** The pages (0-based) a rotate edit turns; looked up once per edit, however many fields ask. */
export function rotatedPages(edit: RotateEdit): ReadonlySet<number> {
  let pages = pageSets.get(edit);
  if (!pages) {
    pages = new Set(edit.pages ?? [edit.page]);
    pageSets.set(edit, pages);
  }
  return pages;
}

export function rotateEditAllowed(edit: RotateEdit, count: number): boolean {
  const pages = edit.pages ?? [edit.page];
  return (
    pages.length > 0 &&
    edit.page >= 0 &&
    edit.page < count &&
    pages.every(page => Number.isInteger(page) && page >= 0 && page < count)
  );
}

/** A field's spot on a page turned upside down: its centre turns with the page, its size stays. */
export function halfTurnRect(rect: PdfRect, page: PageSize): { x: number; y: number } {
  const clamp = (value: number, max: number) => Math.max(0, Math.min(value, Math.max(0, max)));
  return {
    x: clamp(page.width - rect.x - rect.width, page.width - rect.width),
    y: clamp(page.height - rect.y - rect.height, page.height - rect.height),
  };
}

/**
 * The pages (0-based) a choice names: the shown page, every page, or the typed range. Null when
 * the range is empty or not valid for the document.
 */
export function rotateChoicePages(choice: RotateChoice): number[] | null {
  switch (choice.scope) {
    case RotateScope.Current:
      return [choice.current];
    case RotateScope.All:
      return Array.from({ length: choice.count }, (_, index) => index);
    case RotateScope.Pages:
      return choice.range.trim() ? parsePageRange(choice.range, choice.count) : null;
  }
}

/**
 * The single page edit for a choice, so the whole rotation is one step to undo. The page shown
 * afterwards is the current one when it was turned, else the first page turned.
 */
export function rotateEditFor(choice: RotateChoice): PageEdit | null {
  const pages = rotateChoicePages(choice);
  if (!pages?.length) return null;
  const degrees = ROTATE_DEGREES[choice.direction];
  if (pages.length === 1) return { kind: 'rotate', page: pages[0], degrees };
  const page = pages.includes(choice.current) ? choice.current : pages[0];
  return { kind: 'rotate', page, degrees, pages };
}
