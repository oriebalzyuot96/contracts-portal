import type { CompareChangeKind } from '../enums/compare-versions-compare-change-kind.enum';
import type { CompareNote } from '../enums/compare-versions-compare-note.enum';
import type { VersionSide } from '../enums/compare-versions-version-side.enum';

/** A highlight on a page, in points from the top-left corner of the page as it is shown. */
export interface PageBox {
  readonly pageIndex: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface VersionPageSize {
  readonly width: number;
  readonly height: number;
}

/** The words of one change in one version. */
export interface VersionChangeSide {
  readonly pageIndex: number;
  readonly text: string;
  readonly boxes: readonly PageBox[];
}

export interface VersionChange {
  readonly index: number;
  readonly kind: CompareChangeKind;
  readonly earlier?: VersionChangeSide;
  readonly later?: VersionChangeSide;
  /** For an addition or a removal: where the words would sit in the version that lacks them. */
  readonly anchor?: PageBox;
  readonly anchorSide?: VersionSide;
}

export interface VersionSummary {
  readonly identical: boolean;
  readonly changeCount: number;
  readonly wordsAdded: number;
  readonly wordsRemoved: number;
  readonly pagesChanged: number;
  readonly pagesAdded: number;
  readonly pagesRemoved: number;
  readonly pagesMoved: number;
}

export interface VersionComparison {
  /** In the reading order of the later version. */
  readonly changes: readonly VersionChange[];
  readonly summary: VersionSummary;
  readonly notes: readonly CompareNote[];
  readonly earlierPages: readonly VersionPageSize[];
  readonly laterPages: readonly VersionPageSize[];
}

export interface CompareSettings {
  /** Arabic spelling variants (diacritics, elongation, alef forms, digit shapes) count as the same word. */
  readonly foldArabicVariants: boolean;
  readonly ignoreCase: boolean;
  readonly ignorePunctuation: boolean;
}

/** What the comparison needs from the PDF library. */
export interface CompareLibrary {
  compare(
    earlier: Uint8Array,
    later: Uint8Array,
    settings: CompareSettings
  ): Promise<VersionComparison>;
}

/** Draws one page of a PDF into a canvas, `width` CSS pixels wide. */
export interface ComparePageRenderer {
  render(
    bytes: Uint8Array,
    pageIndex: number,
    canvas: HTMLCanvasElement,
    width: number
  ): Promise<void>;
  /** Frees whatever was kept for `bytes`. */
  release(bytes: Uint8Array): void;
}

/** A highlight placed over a drawn page, in percentages of the page. */
export interface PlacedBox {
  readonly changeIndex: number;
  readonly kind: CompareChangeKind;
  readonly active: boolean;
  readonly caret: boolean;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The highlights of the open document, per page, for the editor to draw over its pages. */
export type OpenDocumentMarks = ReadonlyMap<number, readonly PageBox[]>;
