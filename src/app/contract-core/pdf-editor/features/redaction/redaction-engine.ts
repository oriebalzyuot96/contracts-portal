/**
 * True redaction with the in-house PDF library: the content under each box is removed from the
 * file (not covered), the file is fully rewritten, and the result is read back to prove that no
 * text is left under any box.
 */
import { PdfDocument, SaveMode, type PdfPage, type Rect } from '@contract-core/pdf-library';
import { redact } from '@contract-core/pdf-library/content/redact';
import { extractText, fromViewSpace } from '@contract-core/pdf-library/content/text';
import { RedactionCheck } from '../../enums/redaction-check.enum';
import type {
  RedactionBox,
  RedactionBoxCheck,
  RedactionOutcome,
  RedactionReviewItem,
  RedactionSummary,
  ViewRect,
} from '../../types/redaction.types';

/** Glyphs that only touch a box's edge are not under it. */
const EDGE_TOLERANCE = 0.25;

/** The box in PDF user space, whatever the page's rotation and crop box. */
export function userSpaceRect(page: PdfPage, rect: ViewRect): Rect {
  const a = fromViewSpace(page, { x: rect.x, y: rect.y });
  const b = fromViewSpace(page, { x: rect.x + rect.width, y: rect.y + rect.height });
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

function overlaps(
  points: readonly { readonly x: number; readonly y: number }[],
  rect: Rect
): boolean {
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  return (
    Math.max(...xs) > rect.x + EDGE_TOLERANCE &&
    Math.min(...xs) < rect.x + rect.width - EDGE_TOLERANCE &&
    Math.max(...ys) > rect.y + EDGE_TOLERANCE &&
    Math.min(...ys) < rect.y + rect.height - EDGE_TOLERANCE
  );
}

/** The text whose glyphs lie under `rect` (user space), in reading order. */
export function textUnder(page: PdfPage, rect: Rect): string {
  const { glyphs, lines } = extractText(page);
  const covered = new Set<number>();
  let visible = 0;
  glyphs.forEach((glyph, index) => {
    if (!overlaps(glyph.quad, rect)) return;
    covered.add(index);
    if (!glyph.isSpace) visible++;
  });
  if (!visible) return '';
  return lines
    .map(line =>
      Array.from(line.text)
        .filter((_, at) => line.charGlyphs[at] === -1 || covered.has(line.charGlyphs[at]))
        .join('')
        .trim()
    )
    .filter(text => text.length > 0)
    .join(' ')
    .replace(/\s+/g, ' ');
}

function pageOf(document: PdfDocument, box: RedactionBox): PdfPage | null {
  return box.page >= 0 && box.page < document.getPageCount() ? document.getPage(box.page) : null;
}

function load(bytes: Uint8Array): Promise<PdfDocument> {
  return PdfDocument.load(bytes, { updateMetadata: false });
}

/** The review list: every box with the text it would remove. */
export async function previewRedactions(
  bytes: Uint8Array,
  boxes: readonly RedactionBox[]
): Promise<RedactionReviewItem[]> {
  const document = await load(bytes);
  return boxes.map(box => {
    const page = pageOf(document, box);
    return { ...box, text: page ? textUnder(page, userSpaceRect(page, box.rect)) : '' };
  });
}

/** Reads the redacted file back: the text still under each box, which must be none. */
export async function verifyRedactions(
  bytes: Uint8Array,
  boxes: readonly RedactionBox[]
): Promise<RedactionBoxCheck[]> {
  const document = await load(bytes);
  return boxes.map(box => {
    const page = pageOf(document, box);
    const leftover = page ? textUnder(page, userSpaceRect(page, box.rect)) : '';
    return {
      id: box.id,
      page: box.page,
      outcome: leftover ? RedactionCheck.Leaked : RedactionCheck.Clean,
      leftover,
    };
  });
}

/** Turns a JPEG into 8-bit RGB samples of the given size, or null when it cannot. */
export type PictureDecoder = (
  jpeg: Uint8Array,
  width: number,
  height: number
) => Promise<Uint8Array | null>;

/** Decodes a JPEG with the browser; null where the browser cannot (or the picture is broken). */
export const decodeJpegInBrowser: PictureDecoder = async (jpeg, width, height) => {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(new Blob([jpeg as BlobPart], { type: 'image/jpeg' }), {
      imageOrientation: 'none',
    });
    const canvas =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const rgb = new Uint8Array(width * height * 3);
    for (let from = 0, to = 0; from < rgba.length; from += 4, to += 3) {
      rgb[to] = rgba[from];
      rgb[to + 1] = rgba[from + 1];
      rgb[to + 2] = rgba[from + 2];
    }
    return rgb;
  } catch {
    return null;
  }
};

interface WantedPicture {
  readonly jpeg: Uint8Array;
  readonly width: number;
  readonly height: number;
  uses: number;
}

function pictureKey(jpeg: Uint8Array, width: number, height: number): string {
  let hash = 2166136261;
  for (let at = 0; at < jpeg.length; at++) hash = Math.imul(hash ^ jpeg[at], 16777619);
  return `${width}x${height}:${jpeg.length}:${hash >>> 0}`;
}

interface PassTotals {
  charactersRemoved: number;
  imagesRemoved: number;
  imagesBlanked: number;
  annotationsRemoved: number;
  imagesRemovedWhole: number;
}

function redactPages(
  document: PdfDocument,
  byPage: ReadonlyMap<number, readonly RedactionBox[]>,
  decodeImage: (jpeg: Uint8Array, width: number, height: number) => Uint8Array | null
): PassTotals {
  const totals: PassTotals = {
    charactersRemoved: 0,
    imagesRemoved: 0,
    imagesBlanked: 0,
    annotationsRemoved: 0,
    imagesRemovedWhole: 0,
  };
  for (const [index, pageBoxes] of byPage) {
    const page = document.getPage(index);
    const report = redact(
      page,
      pageBoxes.map(box => userSpaceRect(page, box.rect)),
      { decodeImage }
    );
    totals.charactersRemoved += report.glyphsRemoved;
    totals.imagesRemoved += report.imagesRemoved;
    totals.imagesBlanked += report.imagesBlanked;
    totals.annotationsRemoved += report.annotationsRemoved;
    totals.imagesRemovedWhole += report.imagesRemovedUnsupported.length;
  }
  return totals;
}

function boxesByPage(document: PdfDocument, boxes: readonly RedactionBox[]): Map<number, RedactionBox[]> {
  const byPage = new Map<number, RedactionBox[]>();
  for (const box of boxes) {
    if (pageOf(document, box)) byPage.set(box.page, [...(byPage.get(box.page) ?? []), box]);
  }
  return byPage;
}

/**
 * Redacts a copy of the file once to find the partly covered JPEGs, then decodes them. Returns the
 * first pass's totals, what was asked for and the pictures that could be decoded.
 */
async function decodePartlyCovered(
  bytes: Uint8Array,
  boxes: readonly RedactionBox[],
  decoder: PictureDecoder
): Promise<{
  document: PdfDocument;
  byPage: Map<number, RedactionBox[]>;
  totals: PassTotals;
  wanted: Map<string, WantedPicture>;
  decoded: Map<string, Uint8Array>;
}> {
  const document = await load(bytes);
  const byPage = boxesByPage(document, boxes);
  const wanted = new Map<string, WantedPicture>();
  const totals = redactPages(document, byPage, (jpeg, width, height) => {
    const key = pictureKey(jpeg, width, height);
    const known = wanted.get(key);
    if (known) known.uses++;
    else wanted.set(key, { jpeg: jpeg.slice(), width, height, uses: 1 });
    return null;
  });
  const decoded = new Map<string, Uint8Array>();
  for (const [key, picture] of wanted) {
    const rgb = await decoder(picture.jpeg, picture.width, picture.height);
    if (rgb && rgb.length === picture.width * picture.height * 3) decoded.set(key, rgb);
  }
  return { document, byPage, totals, wanted, decoded };
}

/** How many partly covered pictures would be removed whole: those no decoder can read. */
export async function picturesRemovedWhole(
  bytes: Uint8Array,
  boxes: readonly RedactionBox[],
  decoder: PictureDecoder = decodeJpegInBrowser
): Promise<number> {
  const { totals, wanted, decoded } = await decodePartlyCovered(bytes, boxes, decoder);
  let saved = 0;
  for (const [key, picture] of wanted) if (decoded.has(key)) saved += picture.uses;
  return Math.max(0, totals.imagesRemovedWhole - saved);
}

/** Removes what is under the boxes, rewrites the file, and verifies the result. */
export async function applyRedactions(
  bytes: Uint8Array,
  boxes: readonly RedactionBox[],
  decoder: PictureDecoder = decodeJpegInBrowser
): Promise<RedactionOutcome> {
  const { document, byPage, totals } = await decodePartlyCovered(bytes, boxes, decoder).then(
    async first => {
      if (!first.decoded.size) return first;
      const again = await load(bytes);
      const pass = redactPages(again, first.byPage, (jpeg, width, height) =>
        first.decoded.get(pictureKey(jpeg, width, height)) ?? null
      );
      return { ...first, document: again, totals: pass };
    }
  );
  const summary = {
    boxes: boxes.length,
    pages: byPage.size,
    charactersRemoved: totals.charactersRemoved,
    imagesRemoved: totals.imagesRemoved,
    imagesBlanked: totals.imagesBlanked,
    annotationsRemoved: totals.annotationsRemoved,
    imagesRemovedWhole: totals.imagesRemovedWhole,
  } satisfies RedactionSummary;
  const redacted = await document.save({ mode: SaveMode.Full, allowBreakingSignatures: true });
  return { bytes: redacted, checks: await verifyRedactions(redacted, boxes), summary };
}
