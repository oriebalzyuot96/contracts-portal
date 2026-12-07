import type { InkMark } from './tools-ink-mark.model';

export interface PageInk {
  readonly index: number;
  /** The shown page's size in points. */
  readonly width: number;
  readonly height: number;
  readonly marks: readonly InkMark[];
  /** Annotations that draw something (not links or pop-ups). */
  readonly annotations: number;
  /** The page has more marks than were kept; it is certainly not blank. */
  readonly saturated: boolean;
  /** Where all visible marks lie together, null when there are none. */
  readonly bounds: InkMark | null;
}
