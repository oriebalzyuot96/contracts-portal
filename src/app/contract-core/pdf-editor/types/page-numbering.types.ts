import type { FitType, PageLabelStyle } from '@contract-core/pdf-library/interactive';
import type { DigitSystem } from '../enums/page-stamps-digit-system.enum';
import type { StampAnchor } from '../enums/page-stamps-stamp-anchor.enum';
import type { StampInk } from '../enums/page-stamps-stamp-ink.enum';

/** A running number written on the pages: `prefix`, the zero-padded number, then `suffix`. */
export interface BatesSettings {
  readonly prefix: string;
  readonly suffix: string;
  /** The number the first page of the range gets. */
  readonly start: number;
  /** The least digits the number is written with, padded with zeros (0 for no padding). */
  readonly width: number;
  readonly digits: DigitSystem;
  readonly anchor: StampAnchor;
  readonly margin: number;
  readonly fontSize: number;
  readonly ink: StampInk;
  /** Pages as typed (`1-3, 5`); empty for every page. */
  readonly range: string;
}

/** One range of page labels, as the person edits it. Pages are 1-based. */
export interface LabelRow {
  readonly id: number;
  readonly startPage: number;
  readonly style: PageLabelStyle;
  readonly prefix: string;
  /** The number the range's first page counts from. */
  readonly start: number;
}

/** One bookmark in reading order; `level` 0 is a top-level entry. Pages are 0-based. */
export interface TocEntry {
  readonly id: number;
  readonly title: string;
  readonly level: number;
  /** The page it opens; null for an entry that opens a link or a destination that is gone. */
  readonly page: number | null;
  readonly url?: string;
  /** How the destination is shown, kept while the page is not changed. */
  readonly fit?: FitType;
  readonly args?: readonly (number | null)[];
  readonly bold: boolean;
  readonly italic: boolean;
  readonly open: boolean;
}
