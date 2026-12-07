/** Colours, angles and the matrix arithmetic the drawing operators use. */
import { ColorType } from './enums/color-type.enum';
import { RotationType } from './enums/rotation-type.enum';
import type { CmykColor, Degrees, GrayColor, Matrix, PdfColor, RgbColor } from './types/graphics.types';
import { formatNumber } from './objects';

const unit = (v: number) => Math.max(0, Math.min(1, v));

export const rgb = (red: number, green: number, blue: number): RgbColor => ({
  type: ColorType.Rgb,
  red: unit(red),
  green: unit(green),
  blue: unit(blue),
});

export const grayscale = (gray: number): GrayColor => ({
  type: ColorType.Grayscale,
  gray: unit(gray),
});

export const cmyk = (cyan: number, magenta: number, yellow: number, key: number): CmykColor => ({
  type: ColorType.Cmyk,
  cyan: unit(cyan),
  magenta: unit(magenta),
  yellow: unit(yellow),
  key: unit(key),
});

export const degrees = (angle: number): Degrees => ({ type: RotationType.Degrees, angle });
/** The matrix that applies `first`, then `second`. */
export function multiply(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first;
  const [A, B, C, D, E, F] = second;
  return [
    a * A + b * C,
    a * B + b * D,
    c * A + d * C,
    c * B + d * D,
    e * A + f * C + E,
    e * B + f * D + F,
  ];
}

const clean = (v: number) => (Math.abs(v) < 1e-10 ? 0 : v);

export function rotation(angleDegrees: number): Matrix {
  const r = (angleDegrees * Math.PI) / 180;
  return [clean(Math.cos(r)), clean(Math.sin(r)), clean(-Math.sin(r)), clean(Math.cos(r)), 0, 0];
}

export function skew(xDegrees: number, yDegrees: number): Matrix {
  return [
    1,
    clean(Math.tan((xDegrees * Math.PI) / 180)),
    clean(Math.tan((yDegrees * Math.PI) / 180)),
    1,
    0,
    0,
  ];
}

export const translation = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const scaling = (x: number, y: number): Matrix => [x, 0, 0, y, 0, 0];

/** Where a point lands under a matrix. */
export function applyMatrix(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function fillColorOp(color: PdfColor): string {
  switch (color.type) {
    case ColorType.Grayscale:
      return `${formatNumber(color.gray)} g`;
    case ColorType.Cmyk:
      return `${[color.cyan, color.magenta, color.yellow, color.key].map(formatNumber).join(' ')} k`;
    default:
      return `${[color.red, color.green, color.blue].map(formatNumber).join(' ')} rg`;
  }
}

export function strokeColorOp(color: PdfColor): string {
  return fillColorOp(color).replace(/ (rg|g|k)$/, (_, op: string) => ` ${op.toUpperCase()}`);
}

export const matrixOp = (m: Matrix) => `${m.map(v => formatNumber(clean(v))).join(' ')} cm`;

export type { CmykColor, Degrees, GrayColor, Matrix, PdfColor, RgbColor } from './types/graphics.types';
