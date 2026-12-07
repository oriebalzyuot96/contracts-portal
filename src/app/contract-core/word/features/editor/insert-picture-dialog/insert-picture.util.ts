import { CropHandle } from '../../../core/enums/crop-handle.enum';
import { PictureSizeSide } from '../../../core/enums/picture-size-side.enum';
import { PICTURE_TYPES } from './constants/picture-types.constants';
import type { Adjust, CropRect, PictureEdit, Size } from './models/insert-picture.model';
import { DEFAULT_QUALITY, FULL_CROP, MAX_PICTURE_MB, MIN_CROP, NEUTRAL_ADJUST, PX_PER_CM, RASTER_DENSITY } from './constants/insert-picture.constants';
import { PictureFileError } from './enums/picture-file-error.enum';
import type { Turn } from './types/insert-picture.types';
import { AspectPreset } from './enums/aspect-preset.enum';

export { PICTURE_ACCEPT, PICTURE_TYPES } from './constants/picture-types.constants';
const BYTES_PER_MB = 1024 * 1024;
const EPSILON = 1e-6;

export function newEdit(): PictureEdit {
  return {
    crop: { ...FULL_CROP },
    turn: 0,
    flipH: false,
    flipV: false,
    adjust: { ...NEUTRAL_ADJUST },
    quality: null,
  };
}

export function checkPictureFile(
  file: { type: string; size: number },
  maxMb = MAX_PICTURE_MB
): PictureFileError | null {
  if (!PICTURE_TYPES.includes(file.type)) return PictureFileError.Type;
  if (file.size > maxMb * BYTES_PER_MB) return PictureFileError.Size;
  return null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Width over height of the picture as shown, after a quarter turn swaps its sides. */
export function orientedSize(w: number, h: number, turn: Turn): Size {
  return turn % 180 ? { w: h, h: w } : { w, h };
}

/** Width over height in pixels of a preset, or null for a free crop. */
export function presetRatio(preset: AspectPreset, picture: Size): number | null {
  switch (preset) {
    case AspectPreset.Free:
      return null;
    case AspectPreset.Original:
      return picture.w / picture.h;
    default: {
      const [a, b] = preset.split(':').map(Number);
      return a / b;
    }
  }
}

/** A pixel ratio as a ratio of the crop's fractions, which depend on the picture's own shape. */
export function fractionRatio(pixelRatio: number, picture: Size): number {
  return (pixelRatio * picture.h) / picture.w;
}

/** The largest centred crop with the pixel ratio `ratio`; the whole picture for a free crop. */
export function cropForAspect(picture: Size, ratio: number | null): CropRect {
  if (!ratio) return { ...FULL_CROP };
  const r = fractionRatio(ratio, picture);
  const w = r >= 1 ? 1 : r;
  const h = r >= 1 ? 1 / r : 1;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

export function moveCrop(rect: CropRect, dx: number, dy: number): CropRect {
  return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.w), y: clamp(rect.y + dy, 0, 1 - rect.h) };
}

/**
 * Drags a handle by (dx, dy) in fractions. The opposite edge or corner stays put; with a ratio
 * (of fractions, see `fractionRatio`) an edge handle grows the crop about its centre line.
 */
export function resizeCrop(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  ratio: number | null,
  min = MIN_CROP
): CropRect {
  const hx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const hy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  const fx = hx === 1 ? rect.x : hx === -1 ? rect.x + rect.w : rect.x + rect.w / 2;
  const fy = hy === 1 ? rect.y : hy === -1 ? rect.y + rect.h : rect.y + rect.h / 2;
  const maxW = hx === 1 ? 1 - fx : hx === -1 ? fx : 2 * Math.min(fx, 1 - fx);
  const maxH = hy === 1 ? 1 - fy : hy === -1 ? fy : 2 * Math.min(fy, 1 - fy);
  let w = rect.w + hx * dx;
  let h = rect.h + hy * dy;
  if (ratio) {
    if (hx && hy) {
      if (Math.abs(dx) / rect.w >= Math.abs(dy) / rect.h) h = w / ratio;
      else w = h * ratio;
    } else if (hx) h = w / ratio;
    else w = h * ratio;
    const lo = Math.max(min, min * ratio);
    w = clamp(w, lo, Math.min(maxW, maxH * ratio));
    h = w / ratio;
  } else {
    w = hx ? clamp(w, min, maxW) : rect.w;
    h = hy ? clamp(h, min, maxH) : rect.h;
  }
  const keepX = !hx && !ratio;
  const keepY = !hy && !ratio;
  return {
    x: keepX ? rect.x : hx === 1 ? fx : hx === -1 ? fx - w : fx - w / 2,
    y: keepY ? rect.y : hy === 1 ? fy : hy === -1 ? fy - h : fy - h / 2,
    w,
    h,
  };
}

/** The crop after the picture turns a quarter clockwise (1) or anticlockwise (-1): it keeps the same part. */
export function turnCrop(r: CropRect, dir: 1 | -1): CropRect {
  return dir === 1
    ? { x: 1 - (r.y + r.h), y: r.x, w: r.h, h: r.w }
    : { x: r.y, y: 1 - (r.x + r.w), w: r.h, h: r.w };
}

export function flipCrop(r: CropRect, horizontal: boolean): CropRect {
  return horizontal ? { ...r, x: 1 - (r.x + r.w) } : { ...r, y: 1 - (r.y + r.h) };
}

export function turnBy(turn: Turn, dir: 1 | -1): Turn {
  return ((((turn + dir * 90) % 360) + 360) % 360) as Turn;
}

/** The preset that fits the turned crop: 4:3 becomes 3:4; one with no mirror becomes free. */
export function turnedPreset(preset: AspectPreset): AspectPreset {
  if (preset === AspectPreset.Landscape) return AspectPreset.Portrait;
  if (preset === AspectPreset.Portrait) return AspectPreset.Landscape;
  return preset === AspectPreset.Wide ? AspectPreset.Free : preset;
}

/** The cropped part of the turned picture, in source pixels. */
export function cropPixels(source: Size, edit: Pick<PictureEdit, 'crop' | 'turn'>): Size {
  const o = orientedSize(source.w, source.h, edit.turn);
  return {
    w: Math.max(1, Math.round(o.w * edit.crop.w)),
    h: Math.max(1, Math.round(o.h * edit.crop.h)),
  };
}

/** A size scaled down, never up, so its width fits `maxWidth`. */
export function fitToWidth(size: Size, maxWidth: number): Size {
  const k = Math.min(1, maxWidth / size.w);
  return { w: size.w * k, h: size.h * k };
}

/** A new width or height, with the other side following `ratio` (width over height) when locked. */
export function resizeTo(
  size: Size,
  side: PictureSizeSide,
  value: number,
  ratio: number | null
): Size {
  if (side === 'w') return { w: value, h: ratio ? value / ratio : size.h };
  return { w: ratio ? value * ratio : size.w, h: value };
}

export const cmToPx = (cm: number) => cm * PX_PER_CM;
export const pxToCm = (px: number) => px / PX_PER_CM;

/** The pixels a re-encoded picture keeps for its size on the page `display` (see RASTER_DENSITY). */
export function rasterSize(crop: Size, display: Size): Size {
  return {
    w: Math.max(1, Math.round(Math.min(crop.w, display.w * RASTER_DENSITY))),
    h: Math.max(1, Math.round(Math.min(crop.h, display.h * RASTER_DENSITY))),
  };
}

/** PNG stays PNG while it has transparent pixels; everything else is written as JPEG. */
export function outputType(sourceType: string, hasAlpha: boolean): 'image/png' | 'image/jpeg' {
  return hasAlpha && sourceType !== 'image/jpeg' && sourceType !== 'image/bmp'
    ? 'image/png'
    : 'image/jpeg';
}

/**
 * A rough file size for a picture of `size` pixels: JPEG at about 0.4 to 4 bits per pixel rising
 * with quality, PNG at about 12 bits per pixel for photographs. Shown as an estimate only.
 */
export function estimateBytes(size: Size, type: string, quality = DEFAULT_QUALITY): number {
  const pixels = size.w * size.h;
  const bitsPerPixel = type === 'image/png' ? 12 : 0.4 + 3.6 * Math.pow(clamp(quality, 0, 1), 3);
  return Math.round((pixels * bitsPerPixel) / 8);
}

export function sameAdjust(a: Adjust, b: Adjust): boolean {
  return (Object.keys(a) as (keyof Adjust)[]).every(k => Math.abs(a[k] - b[k]) < EPSILON);
}

/** True when the edit leaves every pixel as it is, so the original file can be inserted. */
export function isUnchanged(edit: PictureEdit): boolean {
  const c = edit.crop;
  const fullCrop = c.x < EPSILON && c.y < EPSILON && c.w > 1 - EPSILON && c.h > 1 - EPSILON;
  return (
    fullCrop &&
    edit.turn === 0 &&
    !edit.flipH &&
    !edit.flipV &&
    sameAdjust(edit.adjust, NEUTRAL_ADJUST) &&
    edit.quality === null
  );
}

/** The file to insert: the original bytes when nothing changed their pixels, else the rendered picture. */
export async function pictureToInsert(
  original: Blob,
  edit: PictureEdit,
  render: () => Promise<Blob>
): Promise<Blob> {
  return isUnchanged(edit) ? original : render();
}

/** The CSS filter of an adjustment, in the order `adjustPixels` applies it. */
export function filterCss(a: Adjust): string {
  if (sameAdjust(a, NEUTRAL_ADJUST)) return 'none';
  return `brightness(${a.brightness}) contrast(${a.contrast}) saturate(${a.saturate}) grayscale(${a.grayscale}) sepia(${a.sepia})`;
}

type Matrix = [number, number, number, number, number, number, number, number, number];

function saturateMatrix(s: number): Matrix {
  return [
    0.213 + 0.787 * s,
    0.715 - 0.715 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 + 0.285 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 - 0.715 * s,
    0.072 + 0.928 * s,
  ];
}

function grayscaleMatrix(g: number): Matrix {
  const a = 1 - clamp(g, 0, 1);
  return [
    0.2126 + 0.7874 * a,
    0.7152 - 0.7152 * a,
    0.0722 - 0.0722 * a,
    0.2126 - 0.2126 * a,
    0.7152 + 0.2848 * a,
    0.0722 - 0.0722 * a,
    0.2126 - 0.2126 * a,
    0.7152 - 0.7152 * a,
    0.0722 + 0.9278 * a,
  ];
}

function sepiaMatrix(p: number): Matrix {
  const a = 1 - clamp(p, 0, 1);
  return [
    0.393 + 0.607 * a,
    0.769 - 0.769 * a,
    0.189 - 0.189 * a,
    0.349 - 0.349 * a,
    0.686 + 0.314 * a,
    0.168 - 0.168 * a,
    0.272 - 0.272 * a,
    0.534 - 0.534 * a,
    0.131 + 0.869 * a,
  ];
}

const byte = (v: number) => clamp(v, 0, 255);

/**
 * Applies an adjustment to RGBA pixels in place with the formulas of the CSS filter functions
 * (Filter Effects 1), for browsers whose canvas has no `filter`.
 */
export function adjustPixels(data: Uint8ClampedArray, a: Adjust): void {
  if (sameAdjust(a, NEUTRAL_ADJUST)) return;
  const matrices = [saturateMatrix(a.saturate), grayscaleMatrix(a.grayscale), sepiaMatrix(a.sepia)];
  for (let i = 0; i < data.length; i += 4) {
    let r = byte(data[i] * a.brightness);
    let g = byte(data[i + 1] * a.brightness);
    let b = byte(data[i + 2] * a.brightness);
    r = byte((r - 127.5) * a.contrast + 127.5);
    g = byte((g - 127.5) * a.contrast + 127.5);
    b = byte((b - 127.5) * a.contrast + 127.5);
    for (const m of matrices) {
      const nr = byte(m[0] * r + m[1] * g + m[2] * b);
      const ng = byte(m[3] * r + m[4] * g + m[5] * b);
      const nb = byte(m[6] * r + m[7] * g + m[8] * b);
      r = nr;
      g = ng;
      b = nb;
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

/**
 * The canvas transform that draws the source turned and flipped into a canvas of the oriented
 * size: [a, b, c, d, e, f] as for `setTransform`, with the source drawn at (0, 0).
 */
export function orientTransform(
  source: Size,
  turn: Turn,
  flipH: boolean,
  flipV: boolean
): [number, number, number, number, number, number] {
  const o = orientedSize(source.w, source.h, turn);
  const rad = (turn * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const sx = flipH ? -1 : 1;
  const sy = flipV ? -1 : 1;
  // Translate to the oriented centre, flip, turn, then move the source centre to the origin.
  const a = sx * cos;
  const b = sy * sin;
  const c = -sx * sin;
  const d = sy * cos;
  const e = o.w / 2 - (a * source.w) / 2 - (c * source.h) / 2;
  const f = o.h / 2 - (b * source.w) / 2 - (d * source.h) / 2;
  return [a, b, c, d, e, f];
}

/** Where a source pixel lands under a transform from `orientTransform`. */
export function applyTransform(
  t: [number, number, number, number, number, number],
  x: number,
  y: number
): { x: number; y: number } {
  return { x: t[0] * x + t[2] * y + t[4], y: t[1] * x + t[3] * y + t[5] };
}

/** The file name for the inserted picture, with the extension of its type. */
export function pictureName(name: string, type: string): string {
  const ext = type === 'image/jpeg' ? 'jpg' : type.slice(6);
  const base = name.replace(/\.[^.]+$/, '') || 'picture';
  const current = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase();
  if (current === ext || (ext === 'jpg' && current === 'jpeg')) return name;
  return `${base}.${ext}`;
}
