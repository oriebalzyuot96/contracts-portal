/**
 * Pictures and drawn shapes. PNG and JPEG files go into the PDF as they are (JPEG passed through,
 * PNG with its alpha as a soft mask); GIF, BMP, WebP and SVG are drawn on a canvas first; charts,
 * SmartArt and metafiles come from the editor's own renderers. Shapes the editor draws from its
 * preset geometry (rectangles, ellipses, rounded rectangles, lines, polygons) become vector paths.
 */
import type { PdfDocument, PdfImage } from '@contract-core/pdf-library';
import { formatNumber } from '@contract-core/pdf-library';
import type { Crop, ShapeInfo } from '../model';
import { POLYGONS } from '../object-render';
import { drawDeferred, isDeferred } from '../render/deferred';
import { hexColor } from './colors';
import { fillColor, strokeColor } from './glyphs';
import type { PictureLoader } from './pdf-text-export.types';
import { pathOperators } from '../freeform';

const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000);
/** Bezier handle length of a quarter ellipse. */
const KAPPA = 0.5523;
/** Corner radius of the editor's rounded rectangle, as a share of the box. */
const ROUND = 0.12;

const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;

async function blobBytes(blob: Blob | null): Promise<Uint8Array | null> {
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Reads a picture the page shows: its blob or data URL, or a deferred picture drawn now. */
export const loadPicture: PictureLoader = async (src, widthPx, heightPx) => {
  try {
    if (isDeferred(src)) return blobBytes(await drawDeferred(src, widthPx, heightPx));
    if (!/^(blob:|data:image\/)/.test(src)) return null;
    return blobBytes(await (await fetch(src)).blob());
  } catch {
    return null;
  }
};

const looksLikeSvg = (b: Uint8Array) => /^\s*(<\?xml|<svg)/i.test(new TextDecoder().decode(b.subarray(0, 256)));

/** An SVG as PNG: createImageBitmap cannot decode SVG, so it goes through an image element, at twice the box for sharpness. */
async function svgToPng(bytes: Uint8Array, widthPx: number, heightPx: number): Promise<Uint8Array | null> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('svg'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((widthPx || img.width || 300) * 2));
    canvas.height = Math.max(1, Math.round((heightPx || img.height || 150) * 2));
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.drawImage !== 'function') return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return blobBytes(await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png')));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Any other image format as PNG, through the browser's decoder; null where it has none. */
async function toPng(bytes: Uint8Array, widthPx = 0, heightPx = 0): Promise<Uint8Array | null> {
  try {
    if (looksLikeSvg(bytes)) return await svgToPng(bytes, widthPx, heightPx);
    if (typeof createImageBitmap !== 'function') return null;
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.drawImage !== 'function') return null;
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    return blobBytes(blob);
  } catch {
    return null;
  }
}

/** A JPEG larger than this is re-encoded when the export asks for smaller pictures. */
const RECOMPRESS_ABOVE = 150_000;

/** The JPEG at a lower quality through the browser's encoder; the original when that is no smaller or the browser has none. */
export async function recompressJpeg(bytes: Uint8Array, quality: number): Promise<Uint8Array> {
  try {
    if (bytes.length < RECOMPRESS_ABOVE || typeof createImageBitmap !== 'function') return bytes;
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.drawImage !== 'function') return bytes;
    ctx.drawImage(bitmap, 0, 0);
    const smaller = await blobBytes(
      await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
    );
    return smaller && smaller.length < bytes.length ? smaller : bytes;
  } catch {
    return bytes;
  }
}

/** Embedded pictures of one export, each source once. */
export class PictureStore {
  readonly #images = new Map<string, Promise<PdfImage | null>>();
  readonly #ready = new Map<string, PdfImage | null>();

  constructor(
    private readonly pdf: PdfDocument,
    private readonly loader: PictureLoader,
    private readonly jpegQuality: number | null = null
  ) {}

  /** Reads and embeds a picture so `get` can draw it synchronously. */
  async prepare(src: string, widthPx: number, heightPx: number): Promise<void> {
    let pending = this.#images.get(src);
    if (!pending) {
      pending = this.#embed(src, widthPx, heightPx);
      this.#images.set(src, pending);
    }
    this.#ready.set(src, await pending);
  }

  async #embed(src: string, w: number, h: number): Promise<PdfImage | null> {
    const bytes = await this.loader(src, w, h);
    if (!bytes?.length) return null;
    try {
      if (isJpeg(bytes))
        return await this.pdf.embedJpg(
          this.jpegQuality === null ? bytes : await recompressJpeg(bytes, this.jpegQuality)
        );
      if (isPng(bytes)) return await this.pdf.embedPng(bytes);
      const png = await toPng(bytes, w, h);
      return png ? await this.pdf.embedPng(png) : null;
    } catch {
      return null;
    }
  }

  /** The embedded picture, null when it could not be read, undefined when never prepared. */
  get(src: string): PdfImage | null | undefined {
    return this.#ready.get(src);
  }
}

/**
 * Draws a picture filling a w by h box at the current origin (y downwards); a crop shows only its
 * part of the picture, scaled to the box.
 */
/** Gray box when a picture could not be decoded (EMF/metafile/offline); keeps page structure searchable. */
export function placeholderBoxOps(x: number, y: number, w: number, h: number): string {
  return `q ${fillColor('#e8e8e8')} ${strokeColor('#bdbdbd')} 0.5 w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re B Q`;
}

export function imageOps(resource: string, w: number, h: number, crop?: Crop | null): string {
  if (!crop || (!crop.l && !crop.t && !crop.r && !crop.b))
    return `q ${n(w)} 0 0 ${n(-h)} 0 ${n(h)} cm ${resource} Do Q`;
  const fw = w / Math.max(1 - crop.l - crop.r, 0.01);
  const fh = h / Math.max(1 - crop.t - crop.b, 0.01);
  return (
    `q 0 0 ${n(w)} ${n(h)} re W n ` +
    `${n(fw)} 0 0 ${n(-fh)} ${n(-crop.l * fw)} ${n(fh - crop.t * fh)} cm ${resource} Do Q`
  );
}

/** The outline of a preset shape in a w by h box, as path operators (not painted). */
export function shapePath(geom: string, w: number, h: number): string {
  if (Object.hasOwn(POLYGONS, geom)) {
    const pts = POLYGONS[geom].split(' ').map(p => p.split(',').map(Number));
    return (
      pts.map(([x, y], i) => `${n((x / 100) * w)} ${n((y / 100) * h)} ${i ? 'l' : 'm'}`).join(' ') +
      ' h'
    );
  }
  if (geom === 'ellipse') return ellipsePath(w / 2, h / 2, w / 2, h / 2);
  if (geom === 'roundRect') return roundRectPath(w, h, w * ROUND, h * ROUND);
  if (geom === 'line' || geom.startsWith('straightConnector')) return `0 0 m ${n(w)} ${n(h)} l`;
  return `0 0 ${n(w)} ${n(h)} re`;
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return [
    `${n(cx + rx)} ${n(cy)} m`,
    `${n(cx + rx)} ${n(cy + ky)} ${n(cx + kx)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)} c`,
    `${n(cx - kx)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + ky)} ${n(cx - rx)} ${n(cy)} c`,
    `${n(cx - rx)} ${n(cy - ky)} ${n(cx - kx)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)} c`,
    `${n(cx + kx)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - ky)} ${n(cx + rx)} ${n(cy)} c h`,
  ].join(' ');
}

function roundRectPath(w: number, h: number, rx: number, ry: number): string {
  const kx = rx * (1 - KAPPA);
  const ky = ry * (1 - KAPPA);
  return [
    `${n(rx)} 0 m ${n(w - rx)} 0 l`,
    `${n(w - kx)} 0 ${n(w)} ${n(ky)} ${n(w)} ${n(ry)} c ${n(w)} ${n(h - ry)} l`,
    `${n(w)} ${n(h - ky)} ${n(w - kx)} ${n(h)} ${n(w - rx)} ${n(h)} c ${n(rx)} ${n(h)} l`,
    `${n(kx)} ${n(h)} 0 ${n(h - ky)} 0 ${n(h - ry)} c 0 ${n(ry)} l`,
    `0 ${n(ky)} ${n(kx)} 0 ${n(rx)} 0 c h`,
  ].join(' ');
}

/**
 * A shape painted as the editor's SVG paints it: its fill (or picture fill, clipped to the
 * outline) and a stroke of its width in page pixels whatever the box size.
 */
export function shapeOps(shape: ShapeInfo, w: number, h: number, picture: string | null): string {
  const path = shape.path ? pathOperators(shape.path.d, w, h) : shapePath(shape.geom, w, h);
  const open = shape.path ? shape.path.open : shape.geom === 'line' || shape.geom.startsWith('straightConnector');
  const fill = open ? null : hexColor(shape.fill);
  const stroke = hexColor(shape.stroke);
  const width = Number(shape.strokeWidth) || 0;
  const ops: string[] = ['q'];
  if (picture && !open) ops.push(`q ${path} W n ${imageOps(picture, w, h)} Q`);
  else if (fill) ops.push(`${fillColor(fill)} ${path} f`);
  if (stroke && width > 0) ops.push(`${strokeColor(stroke)} ${n(width)} w ${path} S`);
  ops.push('Q');
  return ops.length > 2 ? ops.join(' ') : '';
}
