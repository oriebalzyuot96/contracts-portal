import { DragAutoScroller } from './pdf-drag-scroll';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PdfSize } from './models/geometry-pdf-size.model';
import { pageAt, pageScale } from './pdf-page-drop';
import { type PageBox } from './models/page-drop-page-box.model';
import type { DragEngine } from './types/drag-surface-drag-engine.types';

/** Pages measured around each anchor page while a field is dragged towards another page. */
const DROP_SPAN = 2;
/**
 * The screen side of dragging fields from one page (`page`) to another: where the pointer grabbed,
 * which other page is under it, and what the drag shows meanwhile. Only the pages around the
 * source, the current page and the pages in view are measured, and nothing is attached per page,
 * so a drag costs the same on a document of any length.
 */
export class DragSurface {
  constructor(
    private readonly engine: DragEngine,
    private readonly page: number,
    private readonly zoom: () => number
  ) {}

  /** Where the pointer grabbed a field, in PDF points from its top-left corner. */
  grabOffset(
    x: number,
    y: number,
    origin: DOMRect | undefined,
    rect: PdfRect
  ): { x: number; y: number } {
    const zoom = this.zoom();
    return origin
      ? { x: (x - origin.left) / zoom - rect.x, y: (y - origin.top) / zoom - rect.y }
      : { x: 0, y: 0 };
  }

  /** How far the source page has moved on screen since the drag began (auto-scroll moves it). */
  shift(source: HTMLElement | null, origin: DOMRect | undefined): { x: number; y: number } {
    const now = source?.getBoundingClientRect();
    return origin && now ? { x: now.left - origin.left, y: now.top - origin.top } : { x: 0, y: 0 };
  }

  /** Another page under the pointer, with its box, size and scale; null over the source page. */
  otherPageAt(
    x: number,
    y: number
  ): { page: number; box: PageBox; size: PdfSize | null; scale: number } | null {
    const boxes = this.engine.pageBoxes(
      [this.page, this.engine.currentPage(), ...this.engine.visiblePages()],
      DROP_SPAN
    );
    const over = pageAt(boxes, x, y);
    const box = over === this.page ? undefined : boxes.find(candidate => candidate.page === over);
    if (!box) return null;
    const size = this.engine.pageSize(box.page);
    return { page: box.page, box, size, scale: pageScale(box, size, this.zoom()) };
  }

  /**
   * What a drag that may leave its page shows: the page it would land on outlined, the source
   * page's fields drawn above the pages around it, and the viewer scrolling near its edges.
   */
  cues(source: HTMLElement | null, scrolled: () => void) {
    let outlined: HTMLElement | null = null;
    const scroller = new DragAutoScroller({
      box: () => this.engine.scrollBox(),
      scrollBy: dy => this.engine.scrollByPixels(dy),
      scrolled,
    });
    const over = (page: number | null): void => {
      const element = page === null ? null : this.engine.pageElement(page);
      if (outlined !== element) {
        if (outlined) {
          outlined.style.outline = '';
          outlined.style.outlineOffset = '';
        }
        outlined = element;
        // The outline sits just outside the page, so its corners frame the paper's instead of
        // cutting across them.
        if (outlined) {
          outlined.style.outline = '2px dashed var(--brand)';
          outlined.style.outlineOffset = '3px';
        }
      }
      if (!source) return;
      source.style.overflow = page === null ? '' : 'visible';
      source.style.zIndex = page === null ? '' : '5';
    };
    return {
      over,
      follow: (y: number) => scroller.follow(y),
      end: () => {
        scroller.stop();
        over(null);
      },
    };
  }
}
