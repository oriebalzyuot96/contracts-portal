/**
 * Whole-document page tools: pages as reusable form XObjects, N-up sheets, text stamped on every
 * page (watermarks, headers, footers, page numbers, always marked as artifacts), cropping and
 * resizing, splitting, and a repair pass that rewrites a damaged file.
 */
import { PdfDocument } from '../document';
import { SaveMode } from '../enums/save-mode.enum';
import { decodeStream } from '../filters/decode';
import { StampAlign, StampPosition } from '../enums/stamp-placement.enum';
import { degrees, matrixOp, multiply, rotation, scaling, translation } from '../graphics';
import type { Matrix } from '../types/graphics.types';
import { PdfArray, PdfDict, PdfRef, PdfStream } from '../objects';
import type { PdfPage } from '../page';
import type { PdfFont } from '../types/page.types';
import type { NUpOptions, RepairResult, StampTextOptions } from '../types/tools-page-tools.types';

/** A page's content as a form XObject of the same document, to draw anywhere at any scale. */
export function pageAsForm(page: PdfPage): { ref: PdfRef; width: number; height: number } {
  const context = page.context;
  const box = page.getCropBox();
  const contents = context.lookup(page.node.get('Contents'));
  const parts: Uint8Array[] = [];
  const streams =
    contents instanceof PdfArray
      ? contents.asArray()
      : contents
        ? [page.node.get('Contents')!]
        : [];
  for (const item of streams) {
    const stream = context.lookupMaybe(item, PdfStream);
    if (stream) parts.push(decodeStream(stream), Uint8Array.of(10));
  }
  const length = parts.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  const form = context.flateStream(bytes, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [box.x, box.y, box.x + box.width, box.y + box.height],
    Resources: page.resources() ?? {},
  });
  return { ref: context.register(form), width: box.width, height: box.height };
}

/** A new document with `perSheet` pages of `source` scaled onto each sheet, in reading order. */
export async function nUp(source: PdfDocument, options: NUpOptions): Promise<PdfDocument> {
  const [columns, rows] = options.grid;
  const [sheetWidth, sheetHeight] = options.sheet ?? [841.89, 595.28];
  const margin = options.margin ?? 18;
  const target = await PdfDocument.create();
  const copies = await target.copyPages(source, source.getPageIndices());
  const cellWidth = (sheetWidth - margin * (columns + 1)) / columns;
  const cellHeight = (sheetHeight - margin * (rows + 1)) / rows;
  const perSheet = columns * rows;
  for (let i = 0; i < copies.length; i += perSheet) {
    const sheet = target.addPage([sheetWidth, sheetHeight]);
    copies.slice(i, i + perSheet).forEach((page, slot) => {
      const form = pageAsForm(page);
      const turned = page.getRotation().angle % 180 !== 0;
      const shownWidth = turned ? form.height : form.width;
      const shownHeight = turned ? form.width : form.height;
      const scale = Math.min(cellWidth / shownWidth, cellHeight / shownHeight);
      const column = options.rtl ? columns - 1 - (slot % columns) : slot % columns;
      const row = Math.floor(slot / columns);
      const x = margin + column * (cellWidth + margin) + (cellWidth - shownWidth * scale) / 2;
      const y =
        sheetHeight -
        margin -
        (row + 1) * cellHeight -
        row * margin +
        (cellHeight - shownHeight * scale) / 2;
      const box = page.getCropBox();
      const angle = ((page.getRotation().angle % 360) + 360) % 360;
      const offset: Matrix =
        angle === 90
          ? [1, 0, 0, 1, 0, box.width]
          : angle === 180
            ? [1, 0, 0, 1, box.width, box.height]
            : angle === 270
              ? [1, 0, 0, 1, box.height, 0]
              : [1, 0, 0, 1, 0, 0];
      const placed = [
        translation(-box.x, -box.y),
        rotation(-angle),
        offset,
        scaling(scale, scale),
        translation(x, y),
      ].reduce(multiply);
      const name = sheet.addResource('XObject', 'Pg', form.ref);
      sheet.pushOperators('q', matrixOp(placed), `${name.asString()} Do`, 'Q');
    });
  }
  return target;
}

/** Draws text on every page (or the listed ones) as an artifact: watermarks, headers, footers, page numbers. */
export function stampText(doc: PdfDocument, font: PdfFont, options: StampTextOptions): void {
  const pages = doc.getPages();
  const targets = options.pages ?? pages.map((_, i) => i);
  for (const index of targets) {
    const page = pages[index];
    if (!page) continue;
    const text = options.text(index + 1, pages.length);
    const size = options.size ?? 10;
    const { width, height } = page.getCropBox();
    const textWidth = font.widthOfTextAtSize(text, size);
    const x =
      options.align === StampAlign.Start
        ? 36
        : options.align === StampAlign.End
          ? width - 36 - textWidth
          : (width - textWidth) / 2;
    const y =
      options.y ??
      (options.position === StampPosition.Top
        ? height - 30
        : options.position === StampPosition.Middle
          ? height / 2
          : 24);
    page.pushOperators('/Artifact <</Type /Pagination>> BDC');
    page.drawText(text, {
      x,
      y,
      size,
      font,
      color: options.color,
      opacity: options.opacity,
      rotate: degrees(options.rotate ?? 0),
    });
    page.pushOperators('EMC');
  }
}

/** Crops every listed page to a box (PDF points from the page's lower-left corner). */
export function cropPages(
  doc: PdfDocument,
  box: { x: number; y: number; width: number; height: number },
  pages = doc.getPageIndices()
): void {
  for (const index of pages) doc.getPage(index).setCropBox(box.x, box.y, box.width, box.height);
}

/** Splits a document into files of at most `size` pages each. */
export async function splitByPageCount(bytes: Uint8Array, size: number): Promise<Uint8Array[]> {
  const source = await PdfDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const parts: Uint8Array[] = [];
  for (let start = 0; start < source.getPageCount(); start += Math.max(1, size)) {
    const part = await PdfDocument.create();
    const indices = source.getPageIndices().slice(start, start + Math.max(1, size));
    for (const copy of await part.copyPages(source, indices)) part.addPage(copy);
    parts.push(await part.save());
  }
  return parts;
}

/** Opens a file however damaged, rewrites it in full and says what was repaired. */
export async function repairPdf(bytes: Uint8Array): Promise<RepairResult> {
  const doc = await PdfDocument.load(bytes, { updateMetadata: false });
  const tree = doc.pageTreeRepair;
  const repaired = await doc.save({ mode: SaveMode.Full, allowBreakingSignatures: true });
  const repairs = [...doc.repairs];
  if (tree)
    repairs.push(
      tree.lostPages.length
        ? `Rebuilt the page tree from the ${tree.readableCount} readable pages; lost pages: ${tree.lostPages.join(', ')}`
        : `Rebuilt the page tree from the ${tree.readableCount} readable pages`
    );
  return {
    bytes: repaired,
    repairs,
    pages: doc.getPageCount(),
    lostPages: tree?.lostPages ?? [],
    declaredPages: tree ? tree.declaredCount : doc.getPageCount(),
  };
}

/** The page's own resources dictionary, made when missing. */
export function ownResources(page: PdfPage): PdfDict {
  return page.resources(true)!;
}
