import { ColumnsChoice } from '../enums/layout-tools.enum';
import { MarginPreset, PageOrientation, PaperSize } from '../enums/page-setup.enum';
import { SectionLayout } from '../../engine/page-setup';

/** What the Layout tools show for the section and paragraph at the caret. */
export interface LayoutState {
  margins: MarginPreset;
  orientation: PageOrientation;
  paper: PaperSize;
  columns: ColumnsChoice | '';
  columnLine: boolean;
  lineNumbers: SectionLayout['lineNumbers'];
  /** The caret's paragraph is left out of the line numbering. */
  suppressed: boolean;
  /** Indents in centimetres and spacing in points. */
  start: number;
  end: number;
  before: number;
  after: number;
}

/** Hyphenation Options as the dialog edits them. */
export interface HyphenationValues {
  auto: boolean;
  /** Words in capitals may be hyphenated. */
  caps: boolean;
  /** How close to the margin a word must end before it is hyphenated, in centimetres. */
  zoneCm: number;
  /** The most lines in a row that may end in a hyphen; 0 is no limit. */
  limit: number;
}
