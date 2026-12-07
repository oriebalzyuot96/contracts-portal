import { ShapeType } from '../enums/shape-type.enum';
import type { ShapeStyle } from '../models/objects-shape-style.model';

export const SHAPE_TYPES: readonly ShapeType[] = [
  ShapeType.Rect,
  ShapeType.Rounded,
  ShapeType.Ellipse,
  ShapeType.Line,
  ShapeType.Arrow,
];

export const DEFAULT_SHAPE: ShapeStyle = {
  type: ShapeType.Rect,
  fill: null,
  stroke: '#1a1a1a',
  strokeWidth: 1.5,
  dashed: false,
};
