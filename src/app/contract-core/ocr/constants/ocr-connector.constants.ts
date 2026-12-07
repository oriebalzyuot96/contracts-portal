import { OcrShapeKind } from '../enums/ocr-shape-kind.enum';

/** A line end touches a shape when it is within this many stroke widths of the shape's edge, plus the margin. */
export const OCR_CONNECTOR_STROKE_FACTOR = 1.5;
export const OCR_CONNECTOR_MARGIN_PX = 6;

/** The shapes a line can be joined to. */
export const OCR_CONNECTABLE_KINDS: ReadonlySet<OcrShapeKind> = new Set([
  OcrShapeKind.Rectangle,
  OcrShapeKind.RoundedRectangle,
  OcrShapeKind.Ellipse,
  OcrShapeKind.Triangle,
  OcrShapeKind.Diamond,
]);

/** The shapes that are drawn as a stroke between two ends. */
export const OCR_LINK_KINDS: ReadonlySet<OcrShapeKind> = new Set([OcrShapeKind.Line, OcrShapeKind.Arrow]);
