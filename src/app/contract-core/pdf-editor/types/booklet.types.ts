import type { BindingEdge, SheetOrientation, SheetSide } from '@contract-core/pdf-library/impose';
import type { BookletBlockReason } from '../enums/booklet-block-reason.enum';
import type { BookletSheetSize } from '../enums/booklet-sheet-size.enum';

export interface BookletSettings {
  readonly size: BookletSheetSize;
  readonly orientation: SheetOrientation;
  readonly binding: BindingEdge;
  /** How far each sheet's pages move toward the fold, per sheet from the outermost, in mm. */
  readonly creepMm: number;
  readonly foldMarks: boolean;
  readonly cropMarks: boolean;
}

/** What the booklet needs to know about the open file before offering itself. */
export interface BookletSourceFacts {
  readonly pageCount: number;
  readonly blocked: BookletBlockReason | null;
  /** The document reads right to left (its language or its script); null when it does not say. */
  readonly rightToLeft: boolean | null;
}

/** One printed sheet side for the order preview, with 1-based page numbers (null for a blank). */
export interface BookletSidePreview {
  /** 1-based sheet, counted from the outermost. */
  readonly sheet: number;
  readonly side: SheetSide;
  readonly left: number | null;
  readonly right: number | null;
}

/** The PDF library calls the booklet makes; specs replace them to reach every state. */
export interface BookletLibrary {
  inspect(bytes: Uint8Array): Promise<BookletSourceFacts>;
  write(bytes: Uint8Array, settings: BookletSettings): Promise<Uint8Array>;
}
