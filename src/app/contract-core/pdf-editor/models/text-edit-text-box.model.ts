import type { PdfRect } from './geometry-pdf-rect.model';
import type { ChartData } from '../types/charts-chart.types';
import type { InkStroke } from './annotations-ink-stroke.model';
import type { StickyNote } from './annotations-sticky-note.model';
import type { ImageAdjust } from './objects-image-adjust.model';
import type { ShapeStyle } from './objects-shape-style.model';
import type { TableData } from './objects-table-data.model';
import type { TextRun } from './text-runs-text-run.model';
import type { TextStyle } from './text-edit-text-style.model';

/**
 * One piece of edited text, waiting to be written into the PDF. `rect` is where the text goes, in
 * PDF points from the shown page's top-left corner; its height follows the text. `cover` hides
 * what was there before (the original line), filled with the page's colour.
 */
export interface TextBox {
  readonly id: string;
  readonly page: number;
  readonly rect: PdfRect;
  readonly text: string;
  readonly style: TextStyle;
  /**
   * Pieces of the text with their own formatting over `style`. When set, their texts joined are
   * exactly `text`; a box without them is one run in the box style.
   */
  readonly runs?: readonly TextRun[];
  readonly cover: (PdfRect & { readonly color: string }) | null;
  /** The text the box replaced, when it was opened on a line of the page. */
  readonly original: string | null;
  /** Where the line the box was opened on sits; Apply removes the page's text there. */
  readonly replaces?: PdfRect;
  /**
   * What the box holds: text (the default), a picture, a shape, a table, pen strokes, a sticky note,
   * a redaction (blacked out and removed from the file on Apply), a link area or a chart.
   */
  readonly kind?:
    | 'text'
    | 'image'
    | 'shape'
    | 'table'
    | 'ink'
    | 'note'
    | 'redact'
    | 'link'
    | 'chart';
  readonly image?: { readonly src: string; readonly opacity: number } & ImageAdjust;
  readonly ink?: readonly InkStroke[];
  readonly note?: StickyNote;
  readonly link?: string;
  readonly shape?: ShapeStyle;
  readonly table?: TableData;
  readonly chart?: ChartData;
}
