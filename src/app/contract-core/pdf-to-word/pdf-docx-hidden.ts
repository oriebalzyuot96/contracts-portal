import type { PageStyles } from '@contract-core/pdf-library/models/content-page-styles.model';
import type { Rect } from '@contract-core/pdf-library/page';

/** How much of a picture the invisible words over it must fill to be the words' own picture. */
const MIN_COVER = 0.6;
/** A picture taller than this many lines of the invisible words is a scan or a photo, not a few lines of text. */
const MAX_LINES = 4;

/**
 * The page's styles without the pictures of text that carry the same words invisibly on top: an
 * edited line too long for its box is drawn as a picture with its words laid over it unseen, so it
 * can be searched. The words become the line in Word; the picture would show them a second time.
 * A scanned page, its text recognised and laid over it the same way, keeps its picture.
 */
export function withoutHiddenTextPictures(styles: PageStyles): PageStyles {
  const hidden = styles.spans.filter(span => span.hidden).map(span => span.box);
  if (!hidden.length || !styles.images.length) return styles;
  const images = styles.images.filter(image => !textPicture(image, hidden));
  return images.length === styles.images.length ? styles : { ...styles, images };
}

function textPicture(image: Rect, hidden: readonly Rect[]): boolean {
  const over = hidden.filter(box => overlap(image, box) >= box.width * box.height * 0.5);
  if (!over.length) return false;
  const lineHeight = Math.max(...over.map(box => box.height));
  if (image.height > lineHeight * MAX_LINES) return false;
  const left = Math.max(image.x, Math.min(...over.map(box => box.x)));
  const right = Math.min(image.x + image.width, Math.max(...over.map(box => box.x + box.width)));
  const top = Math.max(image.y, Math.min(...over.map(box => box.y)));
  const bottom = Math.min(image.y + image.height, Math.max(...over.map(box => box.y + box.height)));
  const hull = Math.max(0, right - left) * Math.max(0, bottom - top);
  return hull >= image.width * image.height * MIN_COVER;
}

function overlap(a: Rect, b: Rect): number {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return across > 0 && down > 0 ? across * down : 0;
}
