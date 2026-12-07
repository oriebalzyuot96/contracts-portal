/** A run of one block's text shown on a book page: characters `start` to `end` of the block. */
export interface ReaderFragment {
  readonly block: number;
  readonly start: number;
  readonly end: number;
}

/** Where the reader is: a block and a character in it. */
export interface ReaderAnchor {
  readonly block: number;
  readonly offset: number;
}

interface Box {
  top: number;
  bottom: number;
}

const WORD = /\S+/g;
/** Only running text is cut between pages; rows, pictures and headings move whole. */
const SPLITTABLE = new Set(['paragraph', 'item']);
/** Never left at the foot of a page, away from what they introduce. */
const KEPT_WITH_NEXT = new Set(['heading', 'chapter']);

function wordsOf(element: HTMLElement): Text | null {
  const node = element.querySelector('[data-words]')?.firstChild;
  return node && node.nodeType === Node.TEXT_NODE ? (node as Text) : null;
}

function lengthOf(element: HTMLElement): number {
  return wordsOf(element)?.data.length ?? 0;
}

/**
 * The first word of the block, from `from` on, whose line does not end above `limit`: where the
 * block is cut so its lines up to there fit. Null when not even its first line fits.
 */
function cutAt(
  element: HTMLElement,
  from: number,
  limit: number,
  origin: number
): { offset: number; y: number; lines: number } | null {
  const node = wordsOf(element);
  if (!node) return null;
  const starts: [number, number][] = [];
  WORD.lastIndex = from;
  for (let match = WORD.exec(node.data); match; match = WORD.exec(node.data)) {
    starts.push([match.index, match.index + match[0].length]);
  }
  if (starts.length < 2) return null;
  const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || 0;
  const range = document.createRange();
  const rectsOf = (index: number): DOMRectList => {
    range.setStart(node, starts[index][0]);
    range.setEnd(node, starts[index][1]);
    return range.getClientRects();
  };
  const rectOf = (index: number): DOMRect | undefined => rectsOf(index)[0];
  const lastRectOf = (index: number): DOMRect | undefined => {
    const rects = rectsOf(index);
    return rects[rects.length - 1];
  };
  const half = (rect: DOMRect): number => Math.max(0, (lineHeight - rect.height) / 2);
  const firstRect = rectOf(0);
  if (!firstRect) return null;
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const rect = lastRectOf(middle);
    if (rect && rect.bottom - origin + half(rect) > limit) high = middle;
    else low = middle + 1;
  }
  if (low === 0 || low >= starts.length) return null;
  const rect = rectOf(low);
  if (!rect) return null;
  const y = rect.top - origin - half(rect);
  const top = firstRect.top - origin - half(firstRect);
  return { offset: starts[low][0], y, lines: lineHeight ? Math.round((y - top) / lineHeight) : 2 };
}

/**
 * Cuts the blocks laid out in `flow` (elements with `data-block`, their text in a `data-words`
 * child, their kind in `data-kind`) into pages `height` pixels tall. A paragraph or list item that
 * does not fit is cut at a line, keeping at least two of its lines on a page; any other block moves
 * to the next page whole. A heading is never left at the foot of a page, and a block marked
 * `data-break="page"` starts a page.
 */
export function paginateFlow(flow: HTMLElement, height: number): ReaderFragment[][] {
  const elements = [...flow.querySelectorAll<HTMLElement>('[data-block]')];
  if (!elements.length || height <= 0) return [];
  const origin = flow.getBoundingClientRect().top;
  const boxes: Box[] = elements.map(element => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top - origin, bottom: rect.bottom - origin };
  });
  const blockOf = (element: HTMLElement): number => Number(element.dataset['block']);
  const pages: ReaderFragment[][] = [];
  let index = 0;
  let offset = 0;
  let top = boxes[0].top;

  while (index < elements.length) {
    const limit = top + height;
    const page: ReaderFragment[] = [];
    let next: number | null = null;
    while (index < elements.length) {
      const element = elements[index];
      if (page.length && element.dataset['break'] === 'page') break;
      const length = lengthOf(element);
      if (boxes[index].bottom <= limit + 0.5) {
        page.push({ block: blockOf(element), start: offset, end: length });
        index++;
        offset = 0;
        continue;
      }
      const splittable = SPLITTABLE.has(element.dataset['kind'] ?? '');
      const cut = splittable ? cutAt(element, offset, limit, origin) : null;
      const orphan = cut && cut.lines < 2 && page.length > 0;
      if (cut && !orphan) {
        page.push({ block: blockOf(element), start: offset, end: cut.offset });
        offset = cut.offset;
        next = cut.y;
      } else if (!page.length) {
        page.push({ block: blockOf(element), start: offset, end: length });
        index++;
        offset = 0;
      }
      break;
    }
    const last = page[page.length - 1];
    const lastElement = last && elements.find(element => blockOf(element) === last.block);
    if (
      page.length > 1 &&
      next === null &&
      index < elements.length &&
      last.start === 0 &&
      KEPT_WITH_NEXT.has(lastElement?.dataset['kind'] ?? '')
    ) {
      page.pop();
      index--;
    }
    pages.push(page);
    top = next ?? boxes[index]?.top ?? limit;
  }
  return pages;
}

/** The page that holds the anchor, or the nearest page after it. */
export function pageOfAnchor(pages: readonly ReaderFragment[][], anchor: ReaderAnchor): number {
  for (let page = 0; page < pages.length; page++) {
    for (const fragment of pages[page]) {
      if (fragment.block > anchor.block) return page;
      if (
        fragment.block === anchor.block &&
        anchor.offset < Math.max(fragment.end, fragment.start + 1)
      ) {
        return page;
      }
    }
  }
  return Math.max(0, pages.length - 1);
}
