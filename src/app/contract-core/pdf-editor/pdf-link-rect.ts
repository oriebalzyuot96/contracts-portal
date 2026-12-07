import type { PdfRect } from './models/geometry-pdf-rect.model';

/** The text node and offset where `index` characters of `root`'s text have passed. */
function pointAt(root: HTMLElement, index: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = index;
  let last: Text | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    last = node;
    if (left <= node.data.length) return { node, offset: left };
    left -= node.data.length;
  }
  return last ? { node: last, offset: last.data.length } : { node: root, offset: 0 };
}

/**
 * The area, in the box's own page points, covered by characters `start` to `end` of the text
 * being edited in `el`. `box` is where the box sits on the page; null when nothing is selected
 * or the characters have no area on screen.
 */
export function selectedTextRect(
  el: HTMLElement,
  start: number,
  end: number,
  box: PdfRect
): PdfRect | null {
  if (end <= start) return null;
  const shown = el.getBoundingClientRect();
  if (shown.width <= 0 || shown.height <= 0) return null;
  const from = pointAt(el, start);
  const to = pointAt(el, end);
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
  if (!rects.length) return null;
  const left = Math.min(...rects.map(r => r.left));
  const top = Math.min(...rects.map(r => r.top));
  const right = Math.max(...rects.map(r => r.right));
  const bottom = Math.max(...rects.map(r => r.bottom));
  const sx = box.width / shown.width;
  const sy = box.height / shown.height;
  return {
    x: box.x + (left - shown.left) * sx,
    y: box.y + (top - shown.top) * sy,
    width: (right - left) * sx,
    height: (bottom - top) * sy,
  };
}
