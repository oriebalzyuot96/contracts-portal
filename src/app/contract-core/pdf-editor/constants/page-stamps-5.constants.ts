import { StampInk } from '../enums/page-stamps-stamp-ink.enum';
import type { InkColor } from '../types/page-stamps.types';

/** How far a watermark pinned to an edge sits from it, in points. */
export const WATERMARK_MARGIN = 36;

export const STAMP_INKS: Readonly<Record<StampInk, InkColor>> = {
  [StampInk.Grey]: { r: 0.6, g: 0.64, b: 0.7 },
  [StampInk.Slate]: { r: 0.36, g: 0.39, b: 0.46 },
  [StampInk.Black]: { r: 0.12, g: 0.16, b: 0.22 },
  [StampInk.Red]: { r: 0.78, g: 0.12, b: 0.17 },
  [StampInk.Blue]: { r: 0.11, g: 0.31, b: 0.85 },
  [StampInk.Indigo]: { r: 0.27, g: 0.2, b: 0.89 },
  [StampInk.Green]: { r: 0.02, g: 0.47, b: 0.34 },
  [StampInk.Amber]: { r: 0.71, g: 0.33, b: 0.04 },
};
