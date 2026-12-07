import type { Turn } from '../types/insert-picture.types';

/** The maths of the Insert Picture dialog: crop, turns and flips, sizes and output, with no DOM. */

/** A rectangle in fractions (0 to 1) of the turned and flipped picture. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Each value is a CSS filter amount: 1 leaves brightness, contrast and saturation as they are. */
export interface Adjust {
  brightness: number;
  contrast: number;
  saturate: number;
  grayscale: number;
  sepia: number;
}

export interface PictureEdit {
  crop: CropRect;
  turn: Turn;
  flipH: boolean;
  flipV: boolean;
  adjust: Adjust;
  /** JPEG quality from 0 to 1; null until the person changes it. */
  quality: number | null;
}

export interface Size {
  w: number;
  h: number;
}
