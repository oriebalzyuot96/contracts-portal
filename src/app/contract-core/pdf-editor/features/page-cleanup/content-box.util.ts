import type { ShownMargins } from '../../types/page-cleanup.types';
import { PAPER_LEVEL } from '../../constants/page-cleanup-2.constants';
import type { ContentFractions } from '../../models/page-cleanup-content-fractions.model';

/**
 * Where the content lies in RGBA pixels: the rows and columns that have a pixel darker than
 * paper. Null when the picture is blank.
 */
export function contentFractions(
  data: ArrayLike<number>,
  width: number,
  height: number
): ContentFractions | null {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const at = row + x * 4;
      if (data[at + 3] === 0) continue;
      if (data[at] >= PAPER_LEVEL && data[at + 1] >= PAPER_LEVEL && data[at + 2] >= PAPER_LEVEL)
        continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  return {
    left: left / width,
    top: top / height,
    right: (right + 1) / width,
    bottom: (bottom + 1) / height,
  };
}

/** The margins, in points, that leave `content` plus `padding` points around it. */
export function marginsAround(
  content: ContentFractions,
  page: { width: number; height: number },
  padding: number
): ShownMargins {
  const keep = (value: number): number => Math.max(0, Math.floor(value));
  return {
    left: keep(content.left * page.width - padding),
    top: keep(content.top * page.height - padding),
    right: keep((1 - content.right) * page.width - padding),
    bottom: keep((1 - content.bottom) * page.height - padding),
  };
}

/** The smallest margins of several pages: cutting that much leaves every page's content. */
export function commonMargins(all: readonly ShownMargins[]): ShownMargins | null {
  if (!all.length) return null;
  return {
    top: Math.min(...all.map(m => m.top)),
    right: Math.min(...all.map(m => m.right)),
    bottom: Math.min(...all.map(m => m.bottom)),
    left: Math.min(...all.map(m => m.left)),
  };
}
