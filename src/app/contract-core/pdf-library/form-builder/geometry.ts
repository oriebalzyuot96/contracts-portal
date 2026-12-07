/**
 * From the page as displayed (top-left origin, after /Rotate, relative to the crop box) to PDF
 * user space, and the matrix that keeps a widget's appearance upright on a rotated page.
 */
import type { PdfPage, Rect } from '../page';
import { FormBuilderErrorCode } from '../enums/form-builder-error-code.enum';
import { FormBuilderError } from './errors';
import type { ViewRect } from '../types/form-builder.types';
import type { PageFrame, QuarterTurn, WidgetBox } from '../types/form-builder-geometry.types';
import { FORM_BUILDER_LIMITS } from '../constants/form-builder-3.constants';

/** A /Rotate value as 0, 90, 180 or 270 (negative and oversized values wrapped, others rounded). */
export function quarterTurn(angle: number): QuarterTurn {
  if (!Number.isFinite(angle)) return 0;
  return ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as QuarterTurn;
}

/** The visible part of a page (its crop box) in user space, and its rotation. */
export function pageFrame(page: PdfPage): PageFrame {
  const { x, y, width, height } = page.getCropBox();
  return { x, y, width, height, rotation: quarterTurn(page.getRotation().angle) };
}

/** Size of the page as displayed. */
export function viewSize(frame: PageFrame): { width: number; height: number } {
  const turned = frame.rotation === 90 || frame.rotation === 270;
  return turned
    ? { width: frame.height, height: frame.width }
    : { width: frame.width, height: frame.height };
}

/** A displayed rectangle as a user-space rectangle (lower-left corner, width, height). */
export function viewRectToPdf(frame: PageFrame, rect: ViewRect): Rect {
  const { x: x0, y: y0, width: w, height: h } = frame;
  const { x, y, width, height } = rect;
  switch (frame.rotation) {
    case 90:
      return { x: x0 + y, y: y0 + x, width: height, height: width };
    case 180:
      return { x: x0 + w - x - width, y: y0 + y, width, height };
    case 270:
      return { x: x0 + w - y - height, y: y0 + h - x - width, width: height, height: width };
    default:
      return { x: x0 + x, y: y0 + h - y - height, width, height };
  }
}

/** The inverse of {@link viewRectToPdf}. */
export function pdfRectToView(frame: PageFrame, rect: Rect): ViewRect {
  const { x: x0, y: y0, width: w, height: h } = frame;
  const { x, y, width, height } = rect;
  switch (frame.rotation) {
    case 90:
      return { x: y - y0, y: x - x0, width: height, height: width };
    case 180:
      return { x: x0 + w - x - width, y: y - y0, width, height };
    case 270:
      return { x: y0 + h - y - height, y: x0 + w - x - width, width: height, height: width };
    default:
      return { x: x - x0, y: y0 + h - y - height, width, height };
  }
}

/**
 * The form XObject /Matrix for an appearance drawn upright in a `width` x `height` box: it turns
 * the box counterclockwise by the page rotation (the widget's /MK /R) so the viewer, which turns
 * the page clockwise, shows it upright. The turned box starts at the origin, as the /Rect does.
 */
export function appearanceMatrix(box: WidgetBox): readonly number[] | undefined {
  switch (box.rotation) {
    case 90:
      return [0, 1, -1, 0, box.height, 0];
    case 180:
      return [-1, 0, 0, -1, box.width, box.height];
    case 270:
      return [0, -1, 1, 0, 0, box.width];
    default:
      return undefined;
  }
}

/** Throws unless the rectangle is finite, at least the minimum size and on the displayed page. */
export function assertViewRect(rect: ViewRect, frame: PageFrame, fieldId: string): void {
  const fail = (message: string): never => {
    throw new FormBuilderError(FormBuilderErrorCode.InvalidRect, message, fieldId);
  };
  const values: unknown[] = [rect?.x, rect?.y, rect?.width, rect?.height];
  if (!values.every(v => typeof v === 'number' && Number.isFinite(v)))
    fail('the rectangle has a missing or non-finite coordinate');
  const { minSize, boundsTolerance: slack } = FORM_BUILDER_LIMITS;
  if (rect.width < minSize || rect.height < minSize)
    fail(`the rectangle must be at least ${minSize} point wide and high`);
  const view = viewSize(frame);
  if (
    rect.x < -slack ||
    rect.y < -slack ||
    rect.x + rect.width > view.width + slack ||
    rect.y + rect.height > view.height + slack
  )
    fail(`the rectangle lies outside the displayed page (${view.width} x ${view.height} points)`);
}
