import type { ColorType } from '../enums/color-type.enum';
import type { RotationType } from '../enums/rotation-type.enum';

export interface RgbColor {
  readonly type: ColorType.Rgb;
  readonly red: number;
  readonly green: number;
  readonly blue: number;
}

export interface GrayColor {
  readonly type: ColorType.Grayscale;
  readonly gray: number;
}

export interface CmykColor {
  readonly type: ColorType.Cmyk;
  readonly cyan: number;
  readonly magenta: number;
  readonly yellow: number;
  readonly key: number;
}

export type PdfColor = RgbColor | GrayColor | CmykColor;

export interface Degrees {
  readonly type: RotationType.Degrees;
  readonly angle: number;
}

/** `[a b c d e f]`, the PDF affine matrix (row vector convention). */
export type Matrix = readonly [number, number, number, number, number, number];
