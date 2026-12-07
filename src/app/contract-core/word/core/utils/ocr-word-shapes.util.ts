import { strongDirection } from '../../engine/direction';
import { OcrRegionKind } from '../../../ocr/enums/ocr-region-kind.enum';
import { OcrShapeKind } from '../../../ocr/enums/ocr-shape-kind.enum';
import type { OcrPoint } from '../../../ocr/models/ocr-point.model';
import type { OcrConnector } from '../../../ocr/models/ocr-connector.model';
import type { OcrLayout } from '../../../ocr/models/ocr-layout.model';
import type { OcrRegion } from '../../../ocr/models/ocr-region.model';
import type { OcrShape } from '../../../ocr/models/ocr-shape.model';
import { colourHex } from '../../../ocr/utils/ocr-colour.util';
import { ocrConnectors } from '../../../ocr/utils/ocr-connectors.util';
import type { OcrWordShape } from '../models/ocr-word-shape.model';

const PX_TO_PT = 0.75;
const CONNECTOR = 'straightConnector1';

/** DrawingML preset names; a free outline has none and is left out. */
const GEOMETRY: Partial<Record<OcrShapeKind, string>> = {
  [OcrShapeKind.Rectangle]: 'rect',
  [OcrShapeKind.RoundedRectangle]: 'roundRect',
  [OcrShapeKind.Ellipse]: 'ellipse',
  [OcrShapeKind.Triangle]: 'triangle',
  [OcrShapeKind.Diamond]: 'diamond',
  [OcrShapeKind.Line]: 'line',
  [OcrShapeKind.Arrow]: 'line',
};

function regionText(region: OcrRegion): string {
  return region.lines
    .map(line => line.text.trim())
    .filter(Boolean)
    .join(' ');
}

/** Which ends a straight line starts from: Word draws it from top-left to bottom-right unless flipped. */
function lineFlips(from: OcrPoint, to: OcrPoint, arrow: boolean): { flipH?: true; flipV?: true } {
  const left = to.x < from.x;
  const up = to.y < from.y;
  if (arrow) return { ...(left ? { flipH: true as const } : {}), ...(up ? { flipV: true as const } : {}) };
  return left !== up ? { flipV: true } : {};
}

function wordShape(shape: OcrShape, geometry: string, scale: number, connector: OcrConnector | undefined, text: string): OcrWordShape {
  const straight = geometry === 'line' || geometry === CONNECTOR;
  const ends: readonly [OcrPoint, OcrPoint] | null = connector
    ? [connector.from, connector.to]
    : shape.points.length >= 2
      ? [shape.points[0], shape.points[shape.points.length - 1]]
      : null;
  const box = connector
    ? {
        x: Math.min(connector.from.x, connector.to.x),
        y: Math.min(connector.from.y, connector.to.y),
        width: Math.abs(connector.to.x - connector.from.x),
        height: Math.abs(connector.to.y - connector.from.y),
      }
    : shape.box;
  return {
    geometry,
    x: box.x * scale,
    y: box.y * scale,
    width: Math.max(1, box.width * scale),
    height: straight ? Math.max(0, box.height * scale) : Math.max(1, box.height * scale),
    fill: shape.fill === null ? null : colourHex(shape.fill),
    line: colourHex(shape.stroke),
    lineWidthPt: Math.max(0.5, shape.strokeWidth * scale * PX_TO_PT),
    arrow: shape.kind === OcrShapeKind.Arrow,
    ...(straight && ends ? lineFlips(ends[0], ends[1], shape.kind === OcrShapeKind.Arrow) : {}),
    ...(text && !straight ? { text, rightToLeft: strongDirection(text) === 'rtl' } : {}),
  };
}

/**
 * The recognised shapes of a layout as Word shapes, placed where they were on the picture.
 * A line or arrow whose two ends both touch a closed shape becomes a straight connector between
 * them. Text found inside a closed shape travels with it. `scale` is page CSS pixels per picture
 * pixel. Linear in the regions plus the connector search, O(lines * shapes).
 */
export function ocrWordShapes(layout: OcrLayout, scale: number): OcrWordShape[] {
  const regions = layout.regions.filter(region => region.kind === OcrRegionKind.Shape && region.shape);
  const shapes = regions.flatMap(region => (region.shape ? [region.shape] : []));
  const joined = new Map<number, OcrConnector>();
  for (const connector of ocrConnectors(shapes)) {
    if (connector.fromShape !== null && connector.toShape !== null) joined.set(connector.lineShape, connector);
  }
  const result: OcrWordShape[] = [];
  shapes.forEach((shape, index) => {
    const connector = joined.get(index);
    const geometry = connector ? CONNECTOR : GEOMETRY[shape.kind];
    if (geometry) result.push(wordShape(shape, geometry, scale, connector, regionText(regions[index])));
  });
  return result;
}
