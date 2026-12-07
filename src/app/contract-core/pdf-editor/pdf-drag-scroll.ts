import { type Cancel, scheduleFrame } from '../word/core/utils/schedule.util';
import { edgeScroll } from './pdf-page-drop';
import type { DragScrollHost } from './models/drag-scroll-host.model';
/**
 * Scrolls the viewer while a drag holds the pointer near its top or bottom edge, faster nearer
 * the edge, one step per frame, so pages further on come into view to drop on. It stops by itself
 * once the pointer leaves the edge zone, and on stop(). One frame callback at a time, whatever
 * the document's length.
 */
export class DragAutoScroller {
  private pointerY = 0;
  private cancel: Cancel | null = null;

  constructor(
    private readonly host: DragScrollHost,
    private readonly frame: (run: () => void) => Cancel = scheduleFrame
  ) {}

  /** Whether a scroll step is scheduled. */
  get running(): boolean {
    return this.cancel !== null;
  }

  /** The pointer moved: start scrolling if it is near an edge. */
  follow(y: number): void {
    this.pointerY = y;
    if (!this.cancel && this.step()) this.cancel = this.frame(this.run);
  }

  stop(): void {
    this.cancel?.();
    this.cancel = null;
  }

  private step(): number {
    const box = this.host.box();
    return box ? edgeScroll(this.pointerY, box.top, box.bottom) : 0;
  }

  /** `scrolled` may follow the pointer again and schedule the next frame itself; only one is kept. */
  private readonly run = (): void => {
    this.cancel = null;
    const step = this.step();
    if (!step) return;
    this.host.scrollBy(step);
    this.host.scrolled();
    this.cancel ??= this.frame(this.run);
  };
}
