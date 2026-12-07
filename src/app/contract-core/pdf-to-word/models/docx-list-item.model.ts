import type { DocxListMarker } from './docx-list-marker.model';
import type { DocxParagraph } from './docx-paragraph.model';

/** A paragraph that is an item of a Word list; `numId` and `level` are set once the lists are found. */
export interface DocxListItem {
  readonly marker: DocxListMarker;
  /** Where the marker starts, in points from the leading edge of the text area. */
  readonly lead: number;
  /** Where the item's text starts, in points from the leading edge. */
  readonly textLead: number;
  readonly bold: boolean;
  /** The paragraph written as plain text, marker included, when it turns out not to be an item. */
  readonly fallback: Partial<DocxParagraph>;
  numId?: number;
  level?: number;
}
