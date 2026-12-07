import { edgeScroll } from '../../pdf-page-drop';

/** Scrolls an area on every frame while a pointer held near its top or bottom edge, until stopped. */
export class PageGridAutoScroll {
  private frame = 0;

  /**
   * `pointerY` gives the pointer's viewport y, or null to stop; `scrolled` runs after the area
   * moved, so the gesture can follow.
   */
  start(
    area: () => HTMLElement | undefined,
    pointerY: () => number | null,
    scrolled: () => void
  ): void {
    if (this.frame) return;
    const step = (): void => {
      this.frame = 0;
      const element = area();
      const y = pointerY();
      if (!element || y === null) return;
      const bounds = element.getBoundingClientRect();
      const delta = edgeScroll(y, bounds.top, bounds.bottom);
      if (delta) {
        element.scrollTop += delta;
        scrolled();
      }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
