import { RotateScope } from '../../enums/rotate-scope.enum';
import { parsePageRange } from '../editor-port/page-range.util';

/** The pages (0-based) a scope names; null when a typed range is empty or not valid. */
export function scopePages(
  scope: RotateScope,
  range: string,
  current: number,
  count: number
): number[] | null {
  switch (scope) {
    case RotateScope.Current:
      return current >= 0 && current < count ? [current] : null;
    case RotateScope.All:
      return Array.from({ length: count }, (_, index) => index);
    case RotateScope.Pages: {
      if (!range.trim()) return null;
      const pages = parsePageRange(range, count);
      return pages?.length ? pages : null;
    }
  }
}

/** The page to show afterwards: the current one when it was changed, else the first changed. */
export function shownAfter(pages: readonly number[], current: number): number {
  return pages.includes(current) ? current : pages[0];
}
