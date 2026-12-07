/** A text node of a page's text layer and where its characters sit in the page's joined text. */
export interface TextLayerSegment {
  node: Text;
  start: number;
  end: number;
}

export interface TextLayerText {
  text: string;
  segments: TextLayerSegment[];
}

/**
 * The page's text as pdf.js laid it out in the text layer, in reading order. pdf.js keeps the
 * spaces inside its runs and marks line ends with <br>, so runs are joined as they are and a line
 * end becomes a space.
 */
export function readTextLayer(page: HTMLElement): TextLayerText {
  const layer = page.querySelector('.textLayer');
  if (!layer) return { text: '', segments: [] };
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const segments: TextLayerSegment[] = [];
  let text = '';
  let lineEnded = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as Element).tagName === 'BR') lineEnded = true;
      continue;
    }
    const data = (node as Text).data;
    if (!data) continue;
    if (lineEnded && text && !/\s$/.test(text)) text += ' ';
    lineEnded = false;
    segments.push({ node: node as Text, start: text.length, end: text.length + data.length });
    text += data;
  }
  return { text, segments };
}

/** The boxes on screen of the characters from start to end. */
export function rangeRects(
  segments: readonly TextLayerSegment[],
  start: number,
  end: number
): DOMRect[] {
  const rects: DOMRect[] = [];
  for (const segment of segments) {
    if (segment.end <= start) continue;
    if (segment.start >= end) break;
    const range = document.createRange();
    range.setStart(segment.node, Math.max(start, segment.start) - segment.start);
    range.setEnd(segment.node, Math.min(end, segment.end) - segment.start);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0 && rect.height > 0) rects.push(rect);
    }
  }
  return rects;
}

/** Where in the text a tap at a screen point lands: the run under it, or the closest run. */
export function offsetNearPoint(
  segments: readonly TextLayerSegment[],
  x: number,
  y: number
): number | null {
  let best: { offset: number; distance: number } | null = null;
  for (const segment of segments) {
    const box = segment.node.parentElement?.getBoundingClientRect();
    if (!box || box.width === 0) continue;
    const dx = x < box.left ? box.left - x : x > box.right ? x - box.right : 0;
    const dy = y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0;
    if (dx === 0 && dy === 0) return segment.start;
    const distance = dy * 4 + dx;
    if (!best || distance < best.distance) best = { offset: segment.start, distance };
  }
  return best?.offset ?? null;
}
