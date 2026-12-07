/**
 * Affine matrices in PDF order [a b c d e f] (x' = a x + c y + e, y' = b x + d y + f), in the
 * page's layout pixels with y downwards, so a positive angle turns clockwise as CSS does.
 */
import { formatNumber, type Matrix } from '@contract-core/pdf-library';
import type { Turn } from '../layout';
import type { XForm } from '../xform';

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `first` applied, then `second`. */
export function compose(first: Matrix, second: Matrix): Matrix {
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

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const scale = (x: number, y: number): Matrix => [x, 0, 0, y, 0, 0];
export function rotate(deg: number): Matrix {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [cos, sin, -sin, cos, 0, 0];
}

/** Applies CSS transform functions in their written order (the last one acts first). */
export function cssChain(list: readonly Matrix[]): Matrix {
  return list.reduceRight((m, f) => compose(m, f), IDENTITY);
}

/** A box at (x, y) of w by h, turned and flipped about its middle (an object's a:xfrm). */
export function boxMatrix(x: number, y: number, w: number, h: number, xf: XForm | null): Matrix {
  if (!xf || (!xf.rot && !xf.flipH && !xf.flipV)) return translate(x, y);
  return cssChain([
    translate(x + w / 2, y + h / 2),
    rotate(xf.rot),
    scale(xf.flipH ? -1 : 1, xf.flipV ? -1 : 1),
    translate(-w / 2, -h / 2),
  ]);
}

/** Where a line's own coordinates land on the page: its corner, its text box turns, then its own turn. */
export function lineMatrix(
  x: number,
  y: number,
  turns: readonly Turn[] | undefined,
  rot?: number
): Matrix {
  const list: Matrix[] = [translate(x, y)];
  for (const t of turns ?? [])
    list.push(translate(t.ox, t.oy), rotate(t.deg), translate(-t.ox, -t.oy));
  if (rot) list.push(rotate(rot));
  return cssChain(list);
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export const cm = (m: Matrix) =>
  `${m.map(v => formatNumber(Math.round(v * 10000) / 10000)).join(' ')} cm`;

export const isTranslation = (m: Matrix) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1;
