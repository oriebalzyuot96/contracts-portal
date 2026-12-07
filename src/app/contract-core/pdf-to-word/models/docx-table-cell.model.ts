import type { DocxBorder } from './docx-border.model';
import type { DocxParagraph } from './docx-paragraph.model';

/** A cell of a table row. */
export interface DocxTableCell {
  readonly paragraphs: readonly DocxParagraph[];
  /** How many grid columns the cell spans. */
  readonly span?: number;
  /** Part of a cell that spans rows: it starts the span or continues the one above. */
  readonly vMerge?: 'restart' | 'continue';
  /** Background colour as `RRGGBB`. */
  readonly fill?: string;
  readonly borders?: { readonly top?: DocxBorder; readonly left?: DocxBorder; readonly bottom?: DocxBorder; readonly right?: DocxBorder };
}
