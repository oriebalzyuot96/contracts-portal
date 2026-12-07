import type { StampAlign, StampPosition } from '../enums/stamp-placement.enum';
import type { PdfColor } from './graphics.types';

export interface NUpOptions {
  /** Columns and rows of pages per sheet, such as [2, 1] for 2-up. */
  grid: [number, number];
  /** Sheet size in points; A4 landscape by default. */
  sheet?: [number, number];
  margin?: number;
  /** Fill each row right to left (Arabic documents). */
  rtl?: boolean;
}

export interface StampTextOptions {
  /** The text for a page (1-based) of `total` pages, such as `Page 3 of 10`. */
  text: (page: number, total: number) => string;
  size?: number;
  color?: PdfColor;
  opacity?: number;
  rotate?: number;
  position?: StampPosition;
  align?: StampAlign;
  /** Baseline in points from the bottom; overrides `position`. */
  y?: number;
  /** 0-based pages to stamp; all by default. */
  pages?: number[];
}

export interface RepairResult {
  bytes: Uint8Array;
  repairs: readonly string[];
  /** Pages in the repaired file. */
  pages: number;
  /** Page numbers (1-based, in the damaged file's order) that could not be read and are gone. */
  lostPages: readonly number[];
  /** The page count the damaged file declared, when it declared a usable one. */
  declaredPages: number | undefined;
}
