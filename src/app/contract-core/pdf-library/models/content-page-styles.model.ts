import type { Rect } from '../page';
import { type PageShape } from './content-page-shape.model';
import type { StyledSpan } from './content-styled-span.model';

export interface PageStyles {
  readonly spans: StyledSpan[];
  /** Operator index ranges (inclusive) of the rules found to be underlines. */
  readonly underlineRanges: [number, number][];
  /** Things drawn besides text and underlines: images, painted paths, shadings and forms. */
  readonly graphics: number;
  /** The largest image's share of the page's area (0 to 1). */
  readonly largestImage: number;
  /** Boxes of the images, in view space. */
  readonly images: Rect[];
  /** Axis-aligned rectangles and rules that are painted, in paint order. */
  readonly shapes: PageShape[];
  /** Boxes of painted paths that are not rectangles or straight rules. */
  readonly complex: Rect[];
  /** Forms and shadings, whose content is not read: the page can only be kept as one picture. */
  readonly opaque: number;
}
