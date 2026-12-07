/**
 * Where a revealed field should sit, as an offset from the scroller's top edge: the middle of the
 * part a person can really see. The scroller may run under the window's bottom edge, the on-screen
 * keyboard, or a host's bar (the insets), and the middle of the whole scroller is then hidden.
 * `viewportTop` is where the seen part of the window starts: not 0 while the page is pinch-zoomed.
 */
export function revealCentre(
  scrollerTop: number,
  scrollerBottom: number,
  viewportHeight: number,
  insetTop = 0,
  insetBottom = 0,
  viewportTop = 0
): number {
  const top = Math.max(scrollerTop, viewportTop) + Math.max(0, insetTop);
  const bottom = Math.min(scrollerBottom, viewportTop + viewportHeight) - Math.max(0, insetBottom);
  if (bottom <= top) return Math.max(0, scrollerBottom - scrollerTop) / 2;
  return (top + bottom) / 2 - scrollerTop;
}

export interface RevealScrollInput {
  scrollTop: number;
  scrollLeft: number;
  scrollHeight: number;
  scrollWidth: number;
  clientHeight: number;
  clientWidth: number;
  /** The page box relative to the scroller's box, in screen pixels. */
  pageTop: number;
  pageLeft: number;
  pageHeight: number;
  pageWidth: number;
  /** The field, in PDF points. */
  rect: { x: number; y: number; width: number; height: number };
  /** Screen pixels per PDF point as the viewer draws the page now. */
  scale: number;
  /** Where the field's centre should sit, as offsets from the scroller's top and left edges. */
  centreY: number;
  centreX: number;
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), Math.max(low, high));

/**
 * The scroll position that puts a field's centre at the given spot. The centre is kept inside the
 * page's box and the position inside the scroller's range, so a wrong rectangle or scale can never
 * leave the view on the empty space past a page.
 */
export function revealScroll(input: RevealScrollInput): { top: number; left: number } {
  const y = clamp((input.rect.y + input.rect.height / 2) * input.scale, 0, input.pageHeight);
  const x = clamp((input.rect.x + input.rect.width / 2) * input.scale, 0, input.pageWidth);
  return {
    top: clamp(
      input.scrollTop + input.pageTop + y - input.centreY,
      0,
      input.scrollHeight - input.clientHeight
    ),
    left: clamp(
      input.scrollLeft + input.pageLeft + x - input.centreX,
      0,
      input.scrollWidth - input.clientWidth
    ),
  };
}
