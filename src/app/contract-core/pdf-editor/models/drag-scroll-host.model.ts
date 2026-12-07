/** What the scroller drives: the viewer's box, its scrolling, and the drag that follows it. */
export interface DragScrollHost {
  /** The scrolling viewer's box on screen; null when it is gone. */
  box(): { top: number; bottom: number } | null;
  scrollBy(dy: number): void;
  /** The pages moved under a pointer that did not: the drag finds its page and spot again. */
  scrolled(): void;
}
