interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ShadeBox extends Box {
  readonly fill: string;
}

/** How much of the text's width the box must cover to be the text's own shading. */
const MIN_COVER = 0.7;
const MIN_ROW_OVERLAP = 0.5;
/** A box taller than this many text heights is a panel behind several lines, not one word's shading. */
const MAX_HEIGHT_RATIO = 1.6;
/** How far, in font sizes, a box may reach past the text on each side. */
const MAX_REACH = 0.6;

/**
 * The filled box, if any, drawn right behind a piece of text: the grey behind a blank to fill in,
 * a highlighted word. Written as the text's shading it moves with the text in Word, where a box
 * pinned to the page would be left behind as soon as a line wraps differently. -1 for none.
 */
export function shadeBoxOf(item: Box & { readonly size: number }, boxes: readonly ShadeBox[]): number {
  if (item.width <= 0 || item.height <= 0) return -1;
  return boxes.findIndex(box => {
    if (box.height > item.height * MAX_HEIGHT_RATIO) return false;
    const reach = item.size * MAX_REACH;
    if (box.x < item.x - reach || box.x + box.width > item.x + item.width + reach) return false;
    const across = Math.min(item.x + item.width, box.x + box.width) - Math.max(item.x, box.x);
    const down = Math.min(item.y + item.height, box.y + box.height) - Math.max(item.y, box.y);
    return across >= item.width * MIN_COVER && down >= item.height * MIN_ROW_OVERLAP;
  });
}
