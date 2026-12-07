/**
 * The pictures a page draws in its own content stream, each `Do` with the rectangle it covers, and
 * edits to one of them: removed from the content, moved or resized, or swapped for another
 * picture. Only that `Do` of that page changes; a picture object shared with other pages (or drawn
 * twice on this one) is never altered, so nothing else in the document moves.
 */
import { multiply, type Matrix } from '../graphics';
import { IDENTITY } from '../constants/graphics.constants';
import { PdfDict, PdfName, PdfNumber, PdfRef, PdfStream } from '../objects';
import type { PdfPage } from '../page';
import { ContentInterpreter, contentBytes, initialState } from '../content/interpreter';
import { parseContent, serializeOps, type ContentOp } from '../content/lexer';
import { apply, boxQuad, invert, quadBounds, viewMatrix } from '../content/geometry';
import type {
  ImagePlacement,
  ImagePlacementChange,
  ImagePlacementListing,
} from '../types/tools-image-placements.types';

export type {
  ImagePlacement,
  ImagePlacementChange,
  ImagePlacementListing,
} from '../types/tools-image-placements.types';

function pageOps(page: PdfPage): { ops: ContentOp[]; truncated: boolean } {
  page.flushDrawing();
  const parsed = parseContent(
    contentBytes(page.node.get('Contents'), o => page.context.lookup(o))
  );
  return { ops: parsed.ops, truncated: parsed.truncated };
}

/** The matrix from PDF user space to the page as shown (top-left origin, turn and crop applied). */
export function pageViewMatrix(page: PdfPage): Matrix {
  return viewMatrix(page.getCropBox(), page.getRotation().angle);
}

function placementsIn(page: PdfPage, ops: readonly ContentOp[]): ImagePlacement[] {
  const resources = page.resources();
  const xobjects = resources?.lookupMaybe('XObject', PdfDict);
  const view = pageViewMatrix(page);
  const found: ImagePlacement[] = [];
  const interpreter = new ContentInterpreter(resources, initialState(IDENTITY), {
    image: event => {
      if (!event.name || !event.stream) return;
      const raw = xobjects?.get(event.name);
      const shownQuad = event.quad.map(point => apply(view, point.x, point.y));
      found.push({
        opIndex: event.opIndex,
        name: event.name,
        ref: raw instanceof PdfRef ? raw : null,
        ctm: event.ctm,
        bounds: quadBounds(event.quad),
        shown: quadBounds(shownQuad),
        pixelWidth: event.stream.dict.number('Width') ?? 0,
        pixelHeight: event.stream.dict.number('Height') ?? 0,
      });
    },
  });
  interpreter.run(ops);
  return found;
}

/** The pictures drawn by the page's own content, in drawing order (pictures inside forms are not listed). */
export function listImagePlacements(page: PdfPage): ImagePlacementListing {
  try {
    const { ops, truncated } = pageOps(page);
    if (truncated) return { placements: [], unreadable: true };
    return { placements: placementsIn(page, ops), unreadable: false };
  } catch {
    return { placements: [], unreadable: true };
  }
}

function isPlacement(op: ContentOp | undefined, name: string): boolean {
  return op?.op === 'Do' && op.operands[0] instanceof PdfName && op.operands[0].value === name;
}

function writeOps(page: PdfPage, ops: readonly ContentOp[]): void {
  const ref = page.context.register(page.context.flateStream(serializeOps(ops)));
  page.replaceContents(ref);
}

/**
 * Takes a name the page's content no longer draws out of the page's own XObject resources (a copy
 * when the resources are shared), so a full save can drop a picture nothing uses any more.
 */
function forgetUnused(page: PdfPage, ops: readonly ContentOp[], name: string): void {
  if (ops.some(op => isPlacement(op, name))) return;
  const resources = page.resources(true);
  const xobjects = resources?.lookupMaybe('XObject', PdfDict);
  if (!resources || !xobjects?.has(PdfName.of(name))) return;
  const copy = new PdfDict(page.context);
  for (const [key, value] of xobjects.rawEntries()) if (key !== name) copy.set(key, value);
  resources.set('XObject', copy);
}

/** Removes one placement from the page; false when the page no longer draws `name` at `opIndex`. */
export function removeImagePlacement(page: PdfPage, opIndex: number, name: string): boolean {
  const { ops, truncated } = pageOps(page);
  if (truncated || !isPlacement(ops[opIndex], name)) return false;
  const kept = ops.filter((_, index) => index !== opIndex);
  writeOps(page, kept);
  forgetUnused(page, kept, name);
  page.context.requireFullRewrite('a picture was removed');
  return true;
}

/**
 * Changes one placement: another picture drawn instead and/or a matrix in front of its own.
 * Returns false when the page no longer draws `name` at `opIndex`.
 */
export function changeImagePlacement(
  page: PdfPage,
  opIndex: number,
  name: string,
  change: ImagePlacementChange
): boolean {
  const { ops, truncated } = pageOps(page);
  if (truncated || !isPlacement(ops[opIndex], name)) return false;
  let drawn = name;
  if (change.image) {
    const stream = page.context.lookupMaybe(change.image, PdfStream);
    if (stream?.dict.name('Subtype') !== 'Image') return false;
    drawn = page.addResource('XObject', 'Im', change.image).value;
  }
  const replacement: ContentOp[] = [];
  if (change.matrix) {
    replacement.push(
      { op: 'q', operands: [] },
      { op: 'cm', operands: change.matrix.map(value => PdfNumber.of(clean(value))) }
    );
  }
  replacement.push({ op: 'Do', operands: [PdfName.of(drawn)] });
  if (change.matrix) replacement.push({ op: 'Q', operands: [] });
  const next = [...ops.slice(0, opIndex), ...replacement, ...ops.slice(opIndex + 1)];
  writeOps(page, next);
  if (drawn !== name) {
    forgetUnused(page, next, name);
    page.context.requireFullRewrite('a picture was replaced');
  }
  return true;
}

function clean(value: number): number {
  return Math.abs(value) < 1e-9 ? 0 : Math.round(value * 1e6) / 1e6;
}

/**
 * The matrix for {@link ImagePlacementChange.matrix} that moves a placement drawn with `ctm` so
 * its frame, on the page as shown (`view`), goes from `from` to `to`.
 */
export function moveMatrix(
  ctm: Matrix,
  view: Matrix,
  from: { x: number; y: number; width: number; height: number },
  to: { x: number; y: number; width: number; height: number }
): Matrix | null {
  if (from.width <= 0 || from.height <= 0) return null;
  const sx = to.width / from.width;
  const sy = to.height / from.height;
  const shown: Matrix = [sx, 0, 0, sy, to.x - from.x * sx, to.y - from.y * sy];
  const inverseView = invert(view);
  const inverseCtm = invert(ctm);
  if (!inverseView || !inverseCtm) return null;
  const pageMove = multiply(multiply(view, shown), inverseView);
  return multiply(multiply(ctm, pageMove), inverseCtm);
}

/**
 * The part of the picture's unit square (x and y from 0 to 1, y up) that lies under a rectangle of
 * the page as shown, clamped to the picture.
 */
export function unitRegion(
  ctm: Matrix,
  view: Matrix,
  shown: { x: number; y: number; width: number; height: number }
): { x: number; y: number; width: number; height: number } | null {
  const toUnit = invert(multiply(ctm, view));
  if (!toUnit) return null;
  const quad = boxQuad(toUnit, shown.x, shown.y, shown.x + shown.width, shown.y + shown.height);
  const box = quadBounds(quad);
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  const x1 = Math.min(1, box.x + box.width);
  const y1 = Math.min(1, box.y + box.height);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}
