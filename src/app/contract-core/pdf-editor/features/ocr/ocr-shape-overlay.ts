import { OcrShapeKind } from '../../../ocr/enums/ocr-shape-kind.enum';
import type { OcrShape } from '../../../ocr/models/ocr-shape.model';
import { colourHex } from '../../../ocr/utils/ocr-colour.util';
import { ShapeType } from '../../enums/shape-type.enum';
import type { ShapeStyle } from '@contract-core/pdf-editor/models/objects-shape-style.model';
import type { PageOverlay } from '@contract-core/pdf-editor/models/page-ops-page-overlay.model';
import { CHART_PAPER_COLOUR } from '../../constants/ocr-chart-overlay.constants';
import { SHAPE_COVER_MARGIN, SHAPE_MIN_STROKE } from '../../constants/ocr-shape-overlay.constants';
import type { OcrPageSize } from '../../models/ocr-page-size.model';

interface ShapeLook {
  readonly type: ShapeType;
  readonly preset?: string;
}

const LOOKS: Partial<Record<OcrShapeKind, ShapeLook>> = {
  [OcrShapeKind.Rectangle]: { type: ShapeType.Rect },
  [OcrShapeKind.RoundedRectangle]: { type: ShapeType.Rounded },
  [OcrShapeKind.Ellipse]: { type: ShapeType.Ellipse },
  [OcrShapeKind.Triangle]: { type: ShapeType.Rect, preset: 'triangle' },
  [OcrShapeKind.Diamond]: { type: ShapeType.Rect, preset: 'diamond' },
  [OcrShapeKind.Line]: { type: ShapeType.Line },
  [OcrShapeKind.Arrow]: { type: ShapeType.Arrow },
};

/**
 * A page edit that covers a recognised shape with paper colour and draws it again as a vector shape
 * of the editor's own kind (so it can be selected and restyled). Free outlines have no native kind
 * and return null: they stay part of the page picture. `scale` is page points per picture pixel.
 */
export function ocrShapeOverlay(page: number, shape: OcrShape, size: OcrPageSize, pictureWidth: number): PageOverlay | null {
  const look = LOOKS[shape.kind];
  if (!look) return null;
  const scale = size.width / pictureWidth;
  const rect = { x: shape.box.x * scale, y: shape.box.y * scale, width: shape.box.width * scale, height: shape.box.height * scale };
  const straight = look.type === ShapeType.Line || look.type === ShapeType.Arrow;
  const [from, to] = shape.points;
  const style: ShapeStyle = {
    type: look.type,
    preset: look.preset,
    fill: shape.fill === null ? null : colourHex(shape.fill),
    stroke: colourHex(shape.stroke),
    strokeWidth: Math.max(SHAPE_MIN_STROKE, shape.strokeWidth * scale),
    dashed: false,
    flipH: straight && !!from && !!to && to.x < from.x,
    flipV: straight && !!from && !!to && to.y < from.y,
  };
  const cover = {
    x: rect.x - SHAPE_COVER_MARGIN,
    y: rect.y - SHAPE_COVER_MARGIN,
    width: rect.width + 2 * SHAPE_COVER_MARGIN,
    height: rect.height + 2 * SHAPE_COVER_MARGIN,
    color: CHART_PAPER_COLOUR,
  };
  return { page, cover, image: null, vector: { style, rect } };
}
