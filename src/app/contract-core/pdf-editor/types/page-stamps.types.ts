import type { DigitSystem } from '../enums/page-stamps-digit-system.enum';
import type { HeaderFooterSlot } from '../enums/page-stamps-header-footer-slot.enum';
import type { SealPages } from '../enums/page-stamps-seal-pages.enum';
import type { PageNumberFormat } from '../enums/page-stamps-page-number-format.enum';
import type { StampAlign, StampBaseline } from '../enums/page-stamps-stamp-align.enum';
import type { StampAnchor } from '../enums/page-stamps-stamp-anchor.enum';
import type { StampImageKind } from '../enums/page-stamps-stamp-image-kind.enum';
import type { StampInk } from '../enums/page-stamps-stamp-ink.enum';
import type { WatermarkKind } from '../enums/page-stamps-watermark-kind.enum';

/** A picture chosen for a watermark. */
export interface StampImage {
  readonly bytes: Uint8Array;
  readonly kind: StampImageKind;
  /** An object URL of the picture, for the preview. */
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

export interface WatermarkSettings {
  readonly kind: WatermarkKind;
  readonly text: string;
  readonly image: StampImage | null;
  /** 0.05 to 1. */
  readonly opacity: number;
  /** Degrees, counter-clockwise. */
  readonly rotation: number;
  readonly anchor: StampAnchor;
  readonly fontSize: number;
  /** A picture's width as a share of the page width, 0.1 to 1. */
  readonly imageScale: number;
  readonly ink: StampInk;
  /** Pages as typed (`1-3, 5`); empty for every page. */
  readonly range: string;
  /** Cuts the picture into one strip per page edge; off by default. */
  readonly seal?: SealSettings;
}

/** A picture cut into one strip per page, so it runs across the edges of the stacked pages. */
export interface SealSettings {
  readonly enabled: boolean;
  /** Width of the whole picture across all strips, in points. */
  readonly width: number;
  readonly pages: SealPages;
  /** Strips go on the left edge, for a right-to-left document. */
  readonly rtl: boolean;
  /** Where the picture's middle sits, 0 (top) to 1 (bottom) of the page height. */
  readonly centerY: number;
}

/** The part of a picture a page shows; all in points from the shown page's top-left corner. */
export interface SealStrip {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Where the whole picture would sit, so the strip's window shows its own slice. */
  readonly imageLeft: number;
  readonly imageTop: number;
  readonly imageWidth: number;
  readonly imageHeight: number;
}

export interface HeaderFooterSettings {
  readonly slots: Readonly<Record<HeaderFooterSlot, string>>;
  /** Even-numbered pages take `evenSlots` instead, as Word's "Different odd and even pages". */
  readonly oddEven: boolean;
  readonly evenSlots: Readonly<Record<HeaderFooterSlot, string>>;
  /** A thin line under the header and over the footer. */
  readonly rule: boolean;
  /** Leaves the first page of the range (a cover) without header and footer. */
  readonly skipFirst: boolean;
  /** Left and right places swap sides, for a right-to-left document. */
  readonly mirror?: boolean;
  readonly fontSize: number;
  /** Distance from the page edge, in points. */
  readonly margin: number;
  readonly ink: StampInk;
  readonly range: string;
}

export interface PageNumberSettings {
  readonly format: PageNumberFormat;
  readonly digits: DigitSystem;
  /** The number the first page of the range shows. */
  readonly startAt: number;
  /** Leaves the first page of the range (a cover) unnumbered; counting starts on the next. */
  readonly skipFirst: boolean;
  /** Words written instead of the interface language's. */
  readonly words?: StampWords;
  /** The anchor swaps sides, for a right-to-left document. */
  readonly mirror?: boolean;
  readonly anchor: StampAnchor;
  readonly fontSize: number;
  readonly margin: number;
  readonly ink: StampInk;
  readonly range: string;
}

/** The words a page number is written with, in the language in use. */
export interface StampWords {
  readonly pageWord: string;
  readonly ofWord: string;
}

/** What the placeholders and number formats are filled from. */
export interface StampContext extends StampWords {
  readonly fileName: string;
  readonly dateText: string;
}

/** One thing to draw on one page. Positions are points from the shown page's top-left corner. */
export interface PlannedStamp {
  readonly page: number;
  readonly text: string | null;
  readonly image: StampImage | null;
  readonly x: number;
  readonly y: number;
  readonly align: StampAlign;
  readonly baseline: StampBaseline;
  /** The font size of text, the width of a picture, or the thickness of a rule, in points. */
  readonly size: number;
  /** Text wider than this many points is drawn smaller to fit, then cut short with dots. */
  readonly maxWidth?: number;
  /** For a rule (a thin line, text and image both null): its length in points. */
  readonly rule?: number;
  readonly rotation: number;
  readonly opacity: number;
  readonly ink: StampInk;
  /** A picture drawn as a clipped strip (a cross-page seal) instead of whole. */
  readonly strip?: SealStrip;
}

export interface InkColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface ImageDimensions {
  readonly kind: StampImageKind;
  readonly width: number;
  readonly height: number;
}
