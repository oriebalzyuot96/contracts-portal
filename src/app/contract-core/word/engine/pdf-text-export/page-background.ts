/**
 * The paper of one page beyond a plain colour: a two-colour gradient as an axial shading (DeviceRGB, so
 * it needs no transparency and is valid in PDF/A) or a picture drawn behind everything, stretched or
 * tiled at its pixel size. Operators run in the page writer's pixel space, y downwards.
 */
import type { PdfDocument, PdfPage } from '@contract-core/pdf-library';
import { formatNumber } from '@contract-core/pdf-library';
import type { PageFill } from '../page-fill';
import { rgbOf } from './glyphs';
import { imageOps } from './pictures';

const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000);
const TILES_MAX = 2500;

/** The shading start and end that CSS's linear-gradient(angle) uses on a w by h box; the VML angle 0 runs left to right, clockwise. */
export function gradientAxis(angle: number, w: number, h: number): [number, number, number, number] {
  const rad = ((90 + angle) * Math.PI) / 180;
  const [dx, dy] = [Math.sin(rad), -Math.cos(rad)];
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return [w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half];
}

/** Operators that paint a gradient over the whole page; the shading is registered on the page. */
export function gradientOps(
  pdf: PdfDocument,
  page: PdfPage,
  base: string,
  fill: Extract<PageFill, { kind: 'gradient' }>,
  w: number,
  h: number
): string {
  const ctx = pdf.context;
  const fn = ctx.obj({ FunctionType: 2, Domain: [0, 1], C0: rgbOf(base), C1: rgbOf('#' + fill.color2), N: 1 });
  const shading = ctx.obj({
    ShadingType: 2,
    ColorSpace: 'DeviceRGB',
    Coords: gradientAxis(fill.angle, w, h),
    Function: fn,
    Extend: [true, true],
  });
  const name = page.addResource('Shading', 'Sh', shading).asString();
  return `q 0 0 ${n(w)} ${n(h)} re W n ${name} sh Q`;
}

/** Operators that draw a background picture over the whole page, stretched or tiled from the top left. */
export function pictureOps(
  resource: string,
  size: { width: number; height: number },
  tile: boolean,
  w: number,
  h: number
): string {
  if (!tile) return imageOps(resource, w, h);
  const cols = Math.ceil(w / size.width);
  const rows = Math.ceil(h / size.height);
  if (cols * rows > TILES_MAX) return imageOps(resource, w, h);
  const ops: string[] = [`q 0 0 ${n(w)} ${n(h)} re W n`];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      ops.push(`q 1 0 0 1 ${n(c * size.width)} ${n(r * size.height)} cm ${imageOps(resource, size.width, size.height)} Q`);
  ops.push('Q');
  return ops.join(' ');
}
