import { ImagePageSize } from '../enums/image-page-size.enum';

/** Page sizes in points, portrait. */
export const IMAGE_PAGE_SIZES = {
  [ImagePageSize.A4]: { width: 595.28, height: 841.89 },
  [ImagePageSize.Letter]: { width: 612, height: 792 },
} as const;

/** The largest page side Acrobat accepts, in points. */
export const MAX_PAGE_POINTS = 14400;
