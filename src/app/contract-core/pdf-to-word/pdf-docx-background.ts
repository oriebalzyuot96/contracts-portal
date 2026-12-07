import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { buildPdfjsGetDocumentBase } from 'src/app/core/helpers/pdfjs-document-params';
import { loadPdfjs } from 'src/app/core/helpers/pdfjs-loader';
import type { DocxBackground } from './pdf-docx.types';

/** Pixels per point of the page pictures: 150 dpi. */
const SCALE = 150 / 72;
const MAX_SIDE_PX = 2600;
/** Pictures cut out of a page (a logo, a rule) are small, so they are drawn at 300 dpi to stay sharp when the page is enlarged. */
const CROP_SCALE = 300 / 72;
const MAX_CROP_SIDE_PX = 4000;
/**
 * A page whose cut-out areas cover this share of it is a designed page, built of cards and panels:
 * areas that large stay sharp at the page's own 150 dpi, and at 300 dpi every such page costs four times the drawing and packing.
 */
const DESIGNED_SHARE = 0.4;
const JPEG_QUALITY = 0.85;
/**
 * pdf.js opens the canvas without an alpha channel, so a transparent background turns every pixel
 * the page does not paint opaque black. The page is drawn on white instead.
 */
export const PAGE_WHITE = 'rgb(255,255,255)';

/** pdf.js AnnotationMode.ENABLE: annotations are drawn into the page, so a signature field's drawn signature lands in the picture. */
const ANNOTATIONS_ON_CANVAS = 1;

/** An area of a page, in points from its top-left corner, to cut out of the page picture. */
export interface PictureCrop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A photograph is stored as JPEG, line art as PNG. */
  readonly photographic: boolean;
}

export interface BackgroundRequest {
  readonly pageIndex: number;
  /** The page holds a large image: a photographic page is stored as JPEG, line art as PNG. */
  readonly photographic: boolean;
  /** Whether the whole page is wanted as one picture. */
  readonly background?: boolean;
  /** Areas to cut out, one picture each. */
  readonly crops?: readonly PictureCrop[];
}

export interface RenderedPage {
  readonly background?: DocxBackground;
  /** The pictures of the request's crops, in their order; an area that could not be cut is null. */
  readonly crops: readonly (DocxBackground | null)[];
}

/** Draws the listed pages of a PDF as pictures, one page at a time; a page that fails is left out. */
export type BackgroundRenderer = (
  pdf: Uint8Array,
  requests: readonly BackgroundRequest[],
  onPage?: (done: number) => void
) => Promise<Map<number, RenderedPage>>;

/** The canvas the pages are drawn on: the browser's, or any other that pdf.js can draw on. */
export interface CanvasKit<C> {
  create(width: number, height: number): C;
  render(page: PDFPageProxy, viewport: ReturnType<PDFPageProxy['getViewport']>, canvas: C): Promise<void>;
  crop(canvas: C, x: number, y: number, width: number, height: number): C;
  encode(canvas: C, mime: 'image/png' | 'image/jpeg', quality?: number): Promise<Uint8Array | null>;
  release(canvas: C): void;
}

export function pageRenderParams<V>(canvas: HTMLCanvasElement, viewport: V) {
  return { canvas, viewport, annotationMode: ANNOTATIONS_ON_CANVAS, background: PAGE_WHITE };
}

export const browserCanvasKit: CanvasKit<HTMLCanvasElement> = {
  create(width, height) {
    const canvas = globalThis.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  },
  async render(page, viewport, canvas) {
    await page.render(pageRenderParams(canvas, viewport)).promise;
  },
  crop(canvas, x, y, width, height) {
    const out = this.create(width, height);
    out.getContext('2d')?.drawImage(canvas, x, y, width, height, 0, 0, width, height);
    return out;
  },
  async encode(canvas, mime, quality) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  },
  release(canvas) {
    canvas.width = 0;
    canvas.height = 0;
  },
};

/** Draws the requested pages of an open document, whole and cut into their crops, on the kit's canvas. */
export async function renderPagesWith<C>(
  document: Pick<PDFDocumentProxy, 'getPage'>,
  requests: readonly BackgroundRequest[],
  kit: CanvasKit<C>,
  onPage?: (done: number) => void
): Promise<Map<number, RenderedPage>> {
  const out = new Map<number, RenderedPage>();
  let done = 0;
  for (const { pageIndex, photographic, background, crops = [] } of requests) {
    const page = await document.getPage(pageIndex + 1);
    try {
      const base = page.getViewport({ scale: 1 });
      const cropsOnly = background === false;
      const covered = crops.reduce((sum, crop) => sum + crop.width * crop.height, 0) / Math.max(1, base.width * base.height);
      const fine = cropsOnly && covered < DESIGNED_SHARE;
      const scale = Math.min(fine ? CROP_SCALE : SCALE, (fine ? MAX_CROP_SIDE_PX : MAX_SIDE_PX) / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = kit.create(Math.round(viewport.width), Math.round(viewport.height));
      try {
        await kit.render(page, viewport, canvas);
        const whole =
          background === false
            ? undefined
            : await encoded(kit, canvas, photographic);
        const pieces: (DocxBackground | null)[] = [];
        for (const crop of crops) {
          const x = Math.max(0, Math.floor(crop.x * scale));
          const y = Math.max(0, Math.floor(crop.y * scale));
          const w = Math.min(Math.round(viewport.width) - x, Math.ceil(crop.width * scale));
          const h = Math.min(Math.round(viewport.height) - y, Math.ceil(crop.height * scale));
          if (w < 1 || h < 1) {
            pieces.push(null);
            continue;
          }
          const part = kit.crop(canvas, x, y, w, h);
          try {
            pieces.push(await encoded(kit, part, crop.photographic));
          } finally {
            kit.release(part);
          }
        }
        out.set(pageIndex, { background: whole ?? undefined, crops: pieces });
      } catch {
        // A page that cannot be drawn keeps no picture; its text still converts.
      } finally {
        kit.release(canvas);
      }
    } finally {
      page.cleanup();
      onPage?.(++done);
    }
  }
  return out;
}

async function encoded<C>(kit: CanvasKit<C>, canvas: C, photographic: boolean): Promise<DocxBackground | null> {
  const mime = photographic ? 'image/jpeg' : 'image/png';
  const data = await kit.encode(canvas, mime, photographic ? JPEG_QUALITY : undefined);
  return data ? { data, mime } : null;
}

/** The default renderer: pdf.js draws each page, annotations included, on a canvas that is released after use. */
export const renderBackgroundsWithPdfjs: BackgroundRenderer = async (pdf, requests, onPage) => {
  if (!requests.length) return new Map();
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ ...buildPdfjsGetDocumentBase(false), data: pdf.slice() });
  try {
    return await renderPagesWith(await task.promise, requests, browserCanvasKit, onPage);
  } finally {
    await task.destroy();
  }
};
