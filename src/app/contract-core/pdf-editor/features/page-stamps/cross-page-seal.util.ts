import { parsePageRange } from '../editor-port/page-range.util';
import type { PdfPageSize } from '../../types/pdf-feature-host.types';
import { SealPages } from '../../enums/page-stamps-seal-pages.enum';
import { StampAlign, StampBaseline } from '../../enums/page-stamps-stamp-align.enum';
import type { PlannedStamp, StampImage, WatermarkSettings } from '../../types/page-stamps.types';
/** The pixel columns each of `count` strips takes: equal floors, the last one taking the rest. */
export function stripColumns(imageWidth: number, count: number): { start: number; end: number }[] {
  if (count < 1 || imageWidth < count) return [];
  const each = Math.floor(imageWidth / count);
  return Array.from({ length: count }, (_, index) => ({
    start: index * each,
    end: index === count - 1 ? imageWidth : (index + 1) * each,
  }));
}

/** The 0-based pages of the range that the odd / even choice keeps (odd means pages 1, 3, 5 ...). */
export function sealPageIndices(
  range: string,
  pageCount: number,
  pages: SealPages
): number[] | null {
  const chosen = parsePageRange(range, pageCount);
  if (!chosen) return null;
  if (pages === SealPages.All) return chosen;
  const keep = pages === SealPages.Odd ? 0 : 1;
  return chosen.filter(index => index % 2 === keep);
}

/**
 * One clipped strip per page: strip `i` of `n` goes on page `i` of the chosen pages, on the right
 * edge (the left for right-to-left documents), the picture's middle at `centerY` of each page.
 * Sizes are those of the shown page, so a rotated or differently sized page needs nothing special;
 * null when the range cannot be read, empty when there is nothing to cut.
 */
export function planCrossPageSeal(
  settings: WatermarkSettings,
  image: StampImage,
  pages: readonly PdfPageSize[]
): PlannedStamp[] | null {
  const seal = settings.seal;
  if (!seal) return [];
  const indices = sealPageIndices(settings.range, pages.length, seal.pages);
  if (!indices) return null;
  const columns = stripColumns(image.width, indices.length);
  const imageHeight = (seal.width * image.height) / image.width;
  return indices.map((page, order) => {
    const size = pages[page];
    const { start, end } = columns[order];
    const offset = (start / image.width) * seal.width;
    const width = ((end - start) / image.width) * seal.width;
    const left = seal.rtl ? 0 : size.width - width;
    const top = Math.max(
      0,
      Math.min(size.height - imageHeight, seal.centerY * size.height - imageHeight / 2)
    );
    return {
      page,
      text: null,
      image,
      x: left,
      y: top,
      align: StampAlign.Left,
      baseline: StampBaseline.Top,
      size: width,
      rotation: 0,
      opacity: settings.opacity,
      ink: settings.ink,
      strip: {
        left,
        top,
        width,
        height: imageHeight,
        imageLeft: left - offset,
        imageTop: top,
        imageWidth: seal.width,
        imageHeight,
      },
    };
  });
}
