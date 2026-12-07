import type { Cancel } from '../utils/schedule.util';

/** What the view keeps for one thumbnail rail on screen. */
export interface ThumbRailWatch {
  /** Reports the cards that come near the rail's viewport, to be copied. */
  observer: IntersectionObserver;
  /** Reports the cards scrolled far out of it, whose copies are given back. */
  releaser: IntersectionObserver;
  /** Cancels the pending copy of the rail's changed pages. */
  stop: Cancel;
  /** Cards waiting for their page copy, made a few per frame. */
  queue: Set<HTMLElement>;
  /** Cancels the frame that copies the next cards in the queue. */
  stopFill: Cancel;
  /** Height spacers for cards outside the window of a long document. */
  spaceBefore?: HTMLElement;
  spaceAfter?: HTMLElement;
  /** Rail scroll: moves the card window; cancelled when the rail is released. */
  onScroll?: () => void;
  stopScroll?: Cancel;
  /** Page label last used to name new cards. */
  label?: (n: number) => string;
  /** The page the rail last marked: the one being read, which may not be the caret's page. */
  page?: number;
}
