/**
 * Pictures as PDF pages: where a picture sits on a page of A4, Letter or its own size, and writing
 * the pages. JPEGs go in as they are (DCTDecode), so nothing is re-compressed; a turn is a turn of
 * the drawing, not of the pixels.
 */
import { PdfDocument } from '../document';
import { ImageFormat } from '../enums/image-format.enum';
import { ImagePageSize } from '../enums/image-page-size.enum';
import { degrees } from '../graphics';
import { imageItemValid } from './image-item-valid';
import type { ImagePageItem, ImagePageOptions, ImagePlacement } from '../types/tools-image-pages.types';
import { IMAGE_PAGE_SIZES, MAX_PAGE_POINTS } from '../constants/tools-2.constants';

export { imageItemValid };
export { ImageFormat, ImagePageSize };
export type { ImagePageItem, ImagePageOptions, ImagePlacement } from '../types/tools-image-pages.types';
/** A picture "fit to image" is drawn at 96 dpi: one pixel is 0.75 points. */
const POINTS_PER_PIXEL = 0.75;

/** Margins larger than this share of the smaller page side would leave no room for the picture. */
const MAX_MARGIN_SHARE = 0.25;

/** The picture's size as shown, its turn applied. */
export function shownImageSize(item: Pick<ImagePageItem, 'width' | 'height' | 'turns'>): {
  width: number;
  height: number;
} {
  return item.turns % 180 === 0
    ? { width: item.width, height: item.height }
    : { width: item.height, height: item.width };
}

/**
 * The page a picture gets and where the picture is drawn on it (PDF points, origin bottom-left).
 * A fixed size page turns to landscape for a wide picture; the picture is scaled to fit inside the
 * margins, never distorted, and centred. `rotate` is the anticlockwise turn to draw it with and
 * `width`/`height` the size of the unturned drawing.
 */
export function layoutImagePage(
  item: Pick<ImagePageItem, 'width' | 'height' | 'turns'>,
  options: ImagePageOptions
): ImagePlacement {
  const shown = shownImageSize(item);
  let pageWidth: number;
  let pageHeight: number;
  let boxWidth: number;
  let boxHeight: number;
  let margin = Math.max(0, options.margin);
  if (options.size === ImagePageSize.Fit) {
    const room = Math.max(1, MAX_PAGE_POINTS - 2 * margin);
    const scale = Math.min(
      POINTS_PER_PIXEL,
      room / Math.max(shown.width, shown.height) // keeps the page inside the limit
    );
    boxWidth = shown.width * scale;
    boxHeight = shown.height * scale;
    pageWidth = boxWidth + 2 * margin;
    pageHeight = boxHeight + 2 * margin;
  } else {
    const base = IMAGE_PAGE_SIZES[options.size as Exclude<ImagePageSize, ImagePageSize.Fit>];
    const landscape = shown.width > shown.height;
    pageWidth = landscape ? base.height : base.width;
    pageHeight = landscape ? base.width : base.height;
    margin = Math.min(margin, Math.min(pageWidth, pageHeight) * MAX_MARGIN_SHARE);
    const scale = Math.min(
      (pageWidth - 2 * margin) / shown.width,
      (pageHeight - 2 * margin) / shown.height
    );
    boxWidth = shown.width * scale;
    boxHeight = shown.height * scale;
  }
  const left = (pageWidth - boxWidth) / 2;
  const bottom = (pageHeight - boxHeight) / 2;
  const sideways = item.turns % 180 !== 0;
  const rotate = (360 - item.turns) % 360;
  const at = {
    0: { x: left, y: bottom },
    90: { x: left + boxWidth, y: bottom },
    180: { x: left + boxWidth, y: bottom + boxHeight },
    270: { x: left, y: bottom + boxHeight },
  }[rotate as 0 | 90 | 180 | 270];
  return {
    pageWidth,
    pageHeight,
    x: at.x,
    y: at.y,
    width: sideways ? boxHeight : boxWidth,
    height: sideways ? boxWidth : boxHeight,
    rotate,
  };
}

/** Adds one page per picture to `doc`, the first at index `at`; the number of pages added. */
export async function insertImagePages(
  doc: PdfDocument,
  at: number,
  items: readonly ImagePageItem[],
  options: ImagePageOptions
): Promise<number> {
  for (const [index, item] of items.entries()) {
    if (!imageItemValid(item)) throw new Error(`picture ${index + 1} cannot be used as a page`);
    const image =
      item.format === ImageFormat.Jpeg
        ? await doc.embedJpg(item.bytes)
        : await doc.embedPng(item.bytes);
    const place = layoutImagePage(item, options);
    const page = doc.insertPage(at + index, [place.pageWidth, place.pageHeight]);
    page.drawImage(image, {
      x: place.x,
      y: place.y,
      width: place.width,
      height: place.height,
      rotate: degrees(place.rotate),
    });
  }
  return items.length;
}

/** A new PDF with one page per picture. */
export async function imagesToPdf(
  items: readonly ImagePageItem[],
  options: ImagePageOptions
): Promise<Uint8Array> {
  const doc = await PdfDocument.create();
  await insertImagePages(doc, 0, items, options);
  return doc.save();
}
