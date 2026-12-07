/**
 * Drawing an annotation's appearance into its page's content, the way a viewer shows it
 * (ISO 32000-1 12.5.5), including the NoRotate and NoZoom flags on rotated pages.
 */
import type { PdfContext } from '../context';
import { applyMatrix, multiply, rotation, translation, type Matrix } from '../graphics';
import { formatNumber, PdfArray, PdfDict, PdfName, PdfStream, type PdfObject } from '../objects';
import type { PdfPage, Rect } from '../page';
import { quarterTurn } from './appearance';
import { AnnotationFlag } from '../enums/interactive-annotation-flag.enum';
import { WidgetRotation } from '../enums/interactive-widget-rotation.enum';
import { hasAnnotationFlag, rectOf, refTo } from './shared';
import type { DrawAppearanceOptions } from '../models/interactive-draw-appearance-options.model';

/** The appearance an annotation shows now: /AP /N, or its /AS state when /N holds states. */
export function currentAppearance(context: PdfContext, annot: PdfDict): PdfObject | undefined {
  const ap = annot.lookupMaybe('AP', PdfDict);
  if (!ap) return undefined;
  const normal = ap.get('N');
  const resolved = context.lookup(normal);
  if (resolved instanceof PdfStream) return normal;
  if (!(resolved instanceof PdfDict)) return undefined;
  const state = annot.name('AS');
  const chosen =
    state === undefined
      ? resolved.size === 1
        ? resolved.entries()[0][1]
        : undefined
      : resolved.get(state);
  return context.lookup(chosen) instanceof PdfStream ? chosen : undefined;
}

/** The corner of the rectangle a viewer keeps fixed on screen for a NoRotate annotation. */
function pinCorner(rect: Rect, pageRotation: WidgetRotation): [number, number] {
  const x2 = rect.x + rect.width;
  const y2 = rect.y + rect.height;
  switch (pageRotation) {
    case WidgetRotation.Quarter:
      return [rect.x, rect.y];
    case WidgetRotation.Half:
      return [x2, rect.y];
    case WidgetRotation.ThreeQuarters:
      return [x2, y2];
    default:
      return [rect.x, y2];
  }
}
/**
 * Draws the appearance into the page fitted to `rect` (the bounding box, transformed by the
 * form matrix, mapped onto the rectangle). A NoZoom appearance keeps its own size and a
 * NoRotate one is turned against the page's /Rotate, both pinned at the corner that is top
 * left on screen. Returns false when there is nothing drawable.
 */
export function drawAppearanceIntoPage(
  page: PdfPage,
  appearance: PdfObject | undefined,
  rect: Rect,
  options: DrawAppearanceOptions = {}
): boolean {
  const context = page.context;
  const stream = context.lookupMaybe(appearance, PdfStream);
  if (!stream) return false;
  const bbox = rectOf(stream.dict.get('BBox'), context);
  if (!bbox || rect.width <= 0 || rect.height <= 0) return false;
  const values = stream.dict.lookupMaybe('Matrix', PdfArray)?.asNumbers();
  const matrix: Matrix =
    values && values.length === 6 && values.every(Number.isFinite)
      ? (values as unknown as Matrix)
      : [1, 0, 0, 1, 0, 0];
  const corners = [
    applyMatrix(matrix, bbox.x, bbox.y),
    applyMatrix(matrix, bbox.x + bbox.width, bbox.y),
    applyMatrix(matrix, bbox.x, bbox.y + bbox.height),
    applyMatrix(matrix, bbox.x + bbox.width, bbox.y + bbox.height),
  ];
  const minX = Math.min(...corners.map(c => c[0]));
  const minY = Math.min(...corners.map(c => c[1]));
  const width = Math.max(...corners.map(c => c[0])) - minX;
  const height = Math.max(...corners.map(c => c[1])) - minY;
  if (width <= 0 || height <= 0) return false;

  const flags = options.flags ?? 0;
  const noZoom = hasAnnotationFlag(flags, AnnotationFlag.NoZoom);
  const pageRotation = quarterTurn(page.getRotation().angle);
  const noRotate =
    hasAnnotationFlag(flags, AnnotationFlag.NoRotate) && pageRotation !== WidgetRotation.None;
  let fit: Matrix;
  if (!noZoom && !noRotate) {
    const sx = rect.width / width;
    const sy = rect.height / height;
    fit = [sx, 0, 0, sy, rect.x - minX * sx, rect.y - minY * sy];
  } else {
    const sx = noZoom ? 1 : rect.width / width;
    const sy = noZoom ? 1 : rect.height / height;
    const topLeftAtOrigin: Matrix = [sx, 0, 0, sy, -minX * sx, -(minY + height) * sy];
    const [px, py] = noRotate ? pinCorner(rect, pageRotation) : [rect.x, rect.y + rect.height];
    fit = [topLeftAtOrigin, rotation(noRotate ? pageRotation : 0), translation(px, py)].reduce(
      multiply
    );
  }

  if (!stream.dict.has('Type')) stream.dict.set('Type', PdfName.of('XObject'));
  if (!stream.dict.has('Subtype')) stream.dict.set('Subtype', PdfName.of('Form'));
  if (!stream.dict.has('Resources') && options.fallbackResources) {
    stream.dict.set('Resources', options.fallbackResources);
  }
  const ref = refTo(context, stream, appearance);
  const name = page.addResource('XObject', 'FlatAp', ref);
  page.pushOperators('q', `${fit.map(formatNumber).join(' ')} cm`, `${name.asString()} Do`, 'Q');
  return true;
}
