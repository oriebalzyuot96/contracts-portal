import type { RasterScale } from '../../types/image-tools.types';
import { MAX_PAGE_PIXELS, MAX_PAGE_SIDE, PDF_POINTS_PER_INCH } from '../../constants/image-tools-7.constants';

/** Pixels per point for a resolution, lowered when the page would get too many pixels. */
export function rasterScale(dpi: number, widthPoints: number, heightPoints: number): RasterScale {
  const wanted = dpi / PDF_POINTS_PER_INCH;
  const byArea = Math.sqrt(MAX_PAGE_PIXELS / Math.max(1, widthPoints * heightPoints));
  const bySide = MAX_PAGE_SIDE / Math.max(1, widthPoints, heightPoints);
  const allowed = Math.min(byArea, bySide);
  return wanted <= allowed ? { scale: wanted, limited: false } : { scale: allowed, limited: true };
}
