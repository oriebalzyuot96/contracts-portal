import { fromViewSpace } from '@contract-core/pdf-library/content';
import { PdfDocument } from '@contract-core/pdf-library';
import { SaveMode } from '@contract-core/pdf-library';
import { TrueTypeFont } from '@contract-core/pdf-library/fonts/truetype';
import { formatNumber, PdfDict } from '@contract-core/pdf-library';
import type { PdfImage, PdfPage } from '@contract-core/pdf-library';
import { yieldToUi } from '../editor-port/event-loop.util';
import { StampAlign, StampBaseline } from '../../enums/page-stamps-stamp-align.enum';
import { StampImageKind } from '../../enums/page-stamps-stamp-image-kind.enum';
import type { PlannedStamp } from '../../types/page-stamps.types';
import { STAMP_INKS } from '../../constants/page-stamps-5.constants';
import { artifactStart, removeArtifacts } from './stamp-artifacts.util';
import type { Placement } from '../../models/page-stamps-placement.model';

/** Where the top, middle and bottom of a line of text sit relative to its baseline, in ems. */
const TEXT_TOP = 0.8;
const TEXT_MIDDLE = 0.3;
const TEXT_BOTTOM = -0.25;
const YIELD_EVERY_STAMPS = 200;
/** Smallest size text is shrunk to when it has to fit a width. */
const MIN_FIT_SIZE = 5;
const CUT_MARK = '...';
const ARTIFACT_END = 'EMC';

/**
 * Where a stamp `width` wide goes on the page. `up` is the distance from the stamp's origin up to
 * the point pinned to the anchor. The page's own rotation and crop box are undone, so the stamp
 * reads upright on the page as shown.
 */
function place(page: PdfPage, stamp: PlannedStamp, width: number, up: number): Placement {
  const along =
    stamp.align === StampAlign.Left ? 0 : stamp.align === StampAlign.Right ? width : width / 2;
  const angle = (stamp.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const origin = {
    x: stamp.x - along * cos + up * sin,
    y: stamp.y + along * sin + up * cos,
  };
  const start = fromViewSpace(page, origin);
  const next = fromViewSpace(page, { x: origin.x + cos, y: origin.y - sin });
  return { dx: next.x - start.x, dy: next.y - start.y, x: start.x, y: start.y };
}

function numbers(...values: number[]): string {
  return values.map(formatNumber).join(' ');
}

function opacityOp(page: PdfPage, opacity: number): string | null {
  if (opacity >= 1) return null;
  const state = page.context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity }) as PdfDict;
  return `${page.addResource('ExtGState', 'GS', state).asString()} gs`;
}

/** The text and size that fit `maxWidth`: smaller first, then cut short with dots. */
function fitText(
  text: string,
  size: number,
  font: TrueTypeFont,
  maxWidth: number | undefined
): { text: string; size: number } {
  if (!maxWidth) return { text, size };
  const width = font.widthOfTextAtSize(text, size);
  if (width <= maxWidth) return { text, size };
  const fitted = Math.min(size, Math.max(MIN_FIT_SIZE, (size * maxWidth) / width));
  if (font.widthOfTextAtSize(text, fitted) <= maxWidth) return { text, size: fitted };
  const letters = [...text];
  while (letters.length > 1 && font.widthOfTextAtSize(letters.join('') + CUT_MARK, fitted) > maxWidth) {
    letters.pop();
  }
  return { text: letters.join('') + CUT_MARK, size: fitted };
}

function drawText(
  page: PdfPage,
  stamp: PlannedStamp,
  fullText: string,
  font: TrueTypeFont,
  tag: string
): void {
  const { text, size } = fitText(fullText, stamp.size, font, stamp.maxWidth);
  const up =
    (stamp.baseline === StampBaseline.Top
      ? TEXT_TOP
      : stamp.baseline === StampBaseline.Bottom
        ? TEXT_BOTTOM
        : TEXT_MIDDLE) * size;
  const at = place(page, stamp, font.widthOfTextAtSize(text, size), up);
  const ink = STAMP_INKS[stamp.ink];
  const ops = [
    tag,
    'q',
    opacityOp(page, stamp.opacity),
    'BT',
    `${numbers(ink.r, ink.g, ink.b)} rg`,
    `${page.addResource('Font', 'F', font.ref).asString()} ${formatNumber(size)} Tf`,
    `${numbers(at.dx, at.dy, -at.dy, at.dx, at.x, at.y)} Tm`,
    font.showText(text, size),
    'ET',
    'Q',
    ARTIFACT_END,
  ];
  page.pushOperators(...ops.filter((op): op is string => !!op));
}

/** Draws the picture whole inside a clip of the strip's window, so only that slice shows. */
function drawStrip(page: PdfPage, stamp: PlannedStamp, image: PdfImage, tag: string): void {
  const strip = stamp.strip!;
  const corners = [
    { x: strip.left, y: strip.top },
    { x: strip.left + strip.width, y: strip.top },
    { x: strip.left + strip.width, y: strip.top + strip.height },
    { x: strip.left, y: strip.top + strip.height },
  ].map(corner => fromViewSpace(page, corner));
  const at = place(
    page,
    { ...stamp, x: strip.imageLeft, y: strip.imageTop, rotation: 0, align: StampAlign.Left },
    strip.imageWidth,
    strip.imageHeight
  );
  const [first, ...rest] = corners;
  const ops = [
    tag,
    'q',
    opacityOp(page, stamp.opacity),
    `${numbers(first.x, first.y)} m`,
    ...rest.map(corner => `${numbers(corner.x, corner.y)} l`),
    'h W n',
    `${numbers(
      strip.imageWidth * at.dx,
      strip.imageWidth * at.dy,
      -strip.imageHeight * at.dy,
      strip.imageHeight * at.dx,
      at.x,
      at.y
    )} cm`,
    `${page.addResource('XObject', 'Im', image.ref).asString()} Do`,
    'Q',
    ARTIFACT_END,
  ];
  page.pushOperators(...ops.filter((op): op is string => !!op));
}

function drawImage(page: PdfPage, stamp: PlannedStamp, image: PdfImage, tag: string): void {
  if (stamp.strip) return drawStrip(page, stamp, image, tag);
  const width = stamp.size;
  const height = (width * image.height) / image.width;
  const up =
    stamp.baseline === StampBaseline.Top
      ? height
      : stamp.baseline === StampBaseline.Bottom
        ? 0
        : height / 2;
  const at = place(page, stamp, width, up);
  const ops = [
    tag,
    'q',
    opacityOp(page, stamp.opacity),
    `${numbers(width * at.dx, width * at.dy, -height * at.dy, height * at.dx, at.x, at.y)} cm`,
    `${page.addResource('XObject', 'Im', image.ref).asString()} Do`,
    'Q',
    ARTIFACT_END,
  ];
  page.pushOperators(...ops.filter((op): op is string => !!op));
}

function drawRule(page: PdfPage, stamp: PlannedStamp, length: number, tag: string): void {
  const thickness = stamp.size;
  const at = place(page, stamp, length, thickness / 2);
  const ink = STAMP_INKS[stamp.ink];
  const ops = [
    tag,
    'q',
    opacityOp(page, stamp.opacity),
    `${numbers(ink.r, ink.g, ink.b)} rg`,
    `${numbers(at.dx, at.dy, -at.dy, at.dx, at.x, at.y)} cm`,
    `${numbers(0, 0, length, thickness)} re f`,
    'Q',
    ARTIFACT_END,
  ];
  page.pushOperators(...ops.filter((op): op is string => !!op));
}

/**
 * Writes the planned stamps into the PDF: text shaped and embedded with the TrueType font (so
 * Arabic joins and reads right to left), pictures embedded once and drawn where planned. A signed
 * file is appended to rather than rewritten; stamping changes its page content, so the library
 * refuses it with a `PdfSaveError` unless `allowBreakingSignatures` says the person agreed.
 * With `replaces`, the stamps are tagged as pagination artifacts of that subtype, and whatever an
 * earlier run wrote under the same subtype is first removed from every page.
 */
export async function writeStamps(
  bytes: Uint8Array,
  stamps: readonly PlannedStamp[],
  fontBytes: Uint8Array,
  allowBreakingSignatures = false,
  replaces?: string
): Promise<Uint8Array> {
  const doc = await PdfDocument.load(bytes);
  const pageCount = doc.getPageCount();
  const tag = artifactStart(replaces);
  if (replaces) {
    for (let index = 0; index < pageCount; index++) removeArtifacts(doc.getPage(index), replaces);
  }
  let font: TrueTypeFont | null = null;
  const images = new Map<Uint8Array, PdfImage>();
  let drawn = 0;
  for (const stamp of stamps) {
    if (stamp.page < 0 || stamp.page >= pageCount) continue;
    const page = doc.getPage(stamp.page);
    if (stamp.image) {
      let image = images.get(stamp.image.bytes);
      if (!image) {
        image =
          stamp.image.kind === StampImageKind.Png
            ? await doc.embedPng(stamp.image.bytes)
            : await doc.embedJpg(stamp.image.bytes);
        images.set(stamp.image.bytes, image);
      }
      drawImage(page, stamp, image, tag);
    } else if (stamp.rule) {
      drawRule(page, stamp, stamp.rule, tag);
    } else if (stamp.text) {
      font ??= TrueTypeFont.embed(doc, fontBytes);
      drawText(page, stamp, stamp.text, font, tag);
    }
    if (++drawn % YIELD_EVERY_STAMPS === 0) await yieldToUi();
  }
  font?.finalize();
  return doc.save({ mode: SaveMode.Auto, allowBreakingSignatures });
}
