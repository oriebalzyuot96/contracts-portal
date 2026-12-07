/** Builders for drawn mark-up: rectangles, ellipses, freehand ink, lines, polygons and polylines. */
import type { PdfDocument } from '../document';
import type { PdfColor } from '../graphics';
import { rgb } from '../graphics';
import { PdfName } from '../objects';
import { attach, baseDict, bbox, boundsOf, dashOp, n, opacityResources } from './annotation-base';
import type {
  AnnotationInfo,
  InkOptions,
  LineOptions,
  Point,
  PolyOptions,
  PolySubtype,
  ShapeOptions,
  ShapeSubtype,
} from '../types/interactive-annotations.types';
import { AnnotationSubtype } from '../enums/interactive-annotation-subtype.enum';
import { BorderStyle } from '../enums/interactive-border-style.enum';
import { LineEnding } from '../enums/interactive-line-ending.enum';
import { colorArray, colorComponents, fillOpFor, formXObject, strokeOpFor } from './shared';

const K = 0.5522847498;

function ellipse(cx: number, cy: number, rx: number, ry: number): string[] {
  return [
    `${n(cx + rx)} ${n(cy)} m`,
    `${n(cx + rx)} ${n(cy + ry * K)} ${n(cx + rx * K)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)} c`,
    `${n(cx - rx * K)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + ry * K)} ${n(cx - rx)} ${n(cy)} c`,
    `${n(cx - rx)} ${n(cy - ry * K)} ${n(cx - rx * K)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)} c`,
    `${n(cx + rx * K)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - ry * K)} ${n(cx + rx)} ${n(cy)} c`,
    'h',
  ];
}

function strokeSetup(
  color: PdfColor,
  width: number,
  dashArray: number[] | undefined,
  interior?: PdfColor
): string[] {
  const ops = [strokeOpFor(colorComponents(color))!, `${n(width)} w`];
  const dash = dashOp(dashArray);
  if (dash) ops.push(dash);
  if (interior) ops.push(fillOpFor(colorComponents(interior))!);
  return ops;
}

function borderStyle(doc: PdfDocument, width: number, dashArray: number[] | undefined) {
  return doc.context.obj({
    W: width,
    S: dashArray ? BorderStyle.Dashed : BorderStyle.Solid,
    D: dashArray,
  });
}

/** A rectangle (Square) or ellipse (Circle) inside `rect`. */
export function addShape(
  doc: PdfDocument,
  pageIndex: number,
  type: ShapeSubtype,
  options: ShapeOptions
): AnnotationInfo {
  const { rect } = options;
  const color = options.color ?? rgb(1, 0, 0);
  const bw = options.borderWidth ?? 1;
  const dict = baseDict(doc, pageIndex, type, rect, { ...options, color });
  dict.set('BS', borderStyle(doc, bw, options.dashArray));
  if (options.interiorColor) dict.set('IC', colorArray(doc.context, options.interiorColor));
  const { res, op } = opacityResources(doc, options.opacity);
  const ops: string[] = op ? [op] : [];
  ops.push(...strokeSetup(color, bw, options.dashArray, options.interiorColor));
  const x = rect.x + bw / 2;
  const y = rect.y + bw / 2;
  const w = Math.max(0, rect.width - bw);
  const h = Math.max(0, rect.height - bw);
  if (type === AnnotationSubtype.Square) ops.push(`${n(x)} ${n(y)} ${n(w)} ${n(h)} re`);
  else ops.push(...ellipse(x + w / 2, y + h / 2, w / 2, h / 2));
  ops.push(options.interiorColor ? 'B' : 'S');
  dict.set('AP', doc.context.obj({ N: formXObject(doc.context, bbox(rect), ops.join('\n'), res) }));
  return attach(doc, pageIndex, dict);
}

/** Freehand strokes (an Ink annotation): each path a list of points. */
export function addInk(doc: PdfDocument, pageIndex: number, options: InkOptions): AnnotationInfo {
  const paths = options.paths.filter(p => p.length);
  if (!paths.length) throw new Error('An ink annotation needs at least one point');
  const bw = options.borderWidth ?? 1;
  const rect = boundsOf(paths.flat(), bw);
  const color = options.color ?? rgb(0, 0, 1);
  const dict = baseDict(doc, pageIndex, AnnotationSubtype.Ink, rect, { ...options, color });
  dict.set('InkList', doc.context.obj(paths.map(path => path.flatMap(p => [p.x, p.y]))));
  dict.set('BS', borderStyle(doc, bw, undefined));
  const { res, op } = opacityResources(doc, options.opacity);
  const ops: string[] = op ? [op] : [];
  ops.push(...strokeSetup(color, bw, undefined), '1 J 1 j');
  for (const path of paths) {
    const segments = path.map((p, i) => `${n(p.x)} ${n(p.y)} ${i ? 'l' : 'm'}`);
    if (path.length === 1) segments.push(`${n(path[0].x)} ${n(path[0].y)} l`);
    ops.push(segments.join(' '), 'S');
  }
  dict.set('AP', doc.context.obj({ N: formXObject(doc.context, bbox(rect), ops.join('\n'), res) }));
  return attach(doc, pageIndex, dict);
}

const FILLABLE: readonly LineEnding[] = [
  LineEnding.ClosedArrow,
  LineEnding.RClosedArrow,
  LineEnding.Square,
  LineEnding.Circle,
  LineEnding.Diamond,
];

function along(p: Point, angle: number, length: number): Point {
  return { x: p.x + Math.cos(angle) * length, y: p.y + Math.sin(angle) * length };
}

const pt = (p: Point) => `${n(p.x)} ${n(p.y)}`;

/** Operators for a line ending at `tip`, `angle` pointing out of the line (radians). */
export function lineEndingOps(
  ending: LineEnding,
  tip: Point,
  angle: number,
  size: number,
  filled: boolean
): string[] {
  const paint = filled && FILLABLE.includes(ending) ? 'B' : 'S';
  const half = size / 2;
  switch (ending) {
    case LineEnding.OpenArrow:
    case LineEnding.ClosedArrow:
    case LineEnding.ROpenArrow:
    case LineEnding.RClosedArrow: {
      const reversed = ending === LineEnding.ROpenArrow || ending === LineEnding.RClosedArrow;
      const direction = reversed ? angle + Math.PI : angle;
      const apex = reversed ? along(tip, angle, size) : tip;
      const a = along(apex, direction + (5 * Math.PI) / 6, size);
      const b = along(apex, direction - (5 * Math.PI) / 6, size);
      const closed = ending === LineEnding.ClosedArrow || ending === LineEnding.RClosedArrow;
      return [`${pt(a)} m ${pt(apex)} l ${pt(b)} l${closed ? ' h' : ''} ${closed ? paint : 'S'}`];
    }
    case LineEnding.Square:
      return [`${n(tip.x - half)} ${n(tip.y - half)} ${n(size)} ${n(size)} re ${paint}`];
    case LineEnding.Circle:
      return [...ellipse(tip.x, tip.y, half, half), paint];
    case LineEnding.Diamond: {
      const corners = [0, 1, 2, 3].map(i => along(tip, angle + (i * Math.PI) / 2, half));
      return [
        `${pt(corners[0])} m ${corners
          .slice(1)
          .map(c => `${pt(c)} l`)
          .join(' ')} h ${paint}`,
      ];
    }
    case LineEnding.Butt:
      return [
        `${pt(along(tip, angle + Math.PI / 2, half))} m ${pt(along(tip, angle - Math.PI / 2, half))} l S`,
      ];
    case LineEnding.Slash:
      return [
        `${pt(along(tip, angle + Math.PI / 3, half))} m ${pt(along(tip, angle + Math.PI / 3 + Math.PI, half))} l S`,
      ];
    default:
      return [];
  }
}

function endingsOps(
  points: readonly Point[],
  endings: [LineEnding, LineEnding] | undefined,
  size: number,
  filled: boolean
): string[] {
  if (!endings || points.length < 2) return [];
  const [p0, p1] = [points[0], points[1]];
  const [q0, q1] = [points[points.length - 2], points[points.length - 1]];
  return [
    ...lineEndingOps(endings[0], p0, Math.atan2(p0.y - p1.y, p0.x - p1.x), size, filled),
    ...lineEndingOps(endings[1], q1, Math.atan2(q1.y - q0.y, q1.x - q0.x), size, filled),
  ];
}

function endingSize(width: number): number {
  return Math.max(6, width * 4);
}

/** A straight line with optional endings (arrows, circles, ...). */
export function addLine(doc: PdfDocument, pageIndex: number, options: LineOptions): AnnotationInfo {
  const bw = options.borderWidth ?? 1;
  const size = endingSize(bw);
  const points = [options.start, options.end];
  const rect = boundsOf(points, size + bw);
  const color = options.color ?? rgb(1, 0, 0);
  const context = doc.context;
  const dict = baseDict(doc, pageIndex, AnnotationSubtype.Line, rect, { ...options, color });
  dict.set('L', context.obj(points.flatMap(p => [p.x, p.y])));
  dict.set('BS', borderStyle(doc, bw, options.dashArray));
  if (options.lineEndings) dict.set('LE', context.obj(options.lineEndings.map(e => PdfName.of(e))));
  if (options.interiorColor) dict.set('IC', colorArray(context, options.interiorColor));
  const { res, op } = opacityResources(doc, options.opacity);
  const ops: string[] = op ? [op] : [];
  ops.push(...strokeSetup(color, bw, options.dashArray, options.interiorColor));
  ops.push(`${pt(options.start)} m ${pt(options.end)} l S`, '[] 0 d');
  ops.push(...endingsOps(points, options.lineEndings, size, !!options.interiorColor));
  dict.set('AP', context.obj({ N: formXObject(context, bbox(rect), ops.join('\n'), res) }));
  return attach(doc, pageIndex, dict);
}

/** A closed Polygon or an open PolyLine through the vertices. */
export function addPolygon(
  doc: PdfDocument,
  pageIndex: number,
  type: PolySubtype,
  options: PolyOptions
): AnnotationInfo {
  const vertices = options.vertices;
  if (vertices.length < 2) throw new Error(`A ${type} annotation needs at least two vertices`);
  const bw = options.borderWidth ?? 1;
  const open = type === AnnotationSubtype.PolyLine;
  const size = endingSize(bw);
  const rect = boundsOf(vertices, (open && options.lineEndings ? size : 0) + bw);
  const color = options.color ?? rgb(1, 0, 0);
  const context = doc.context;
  const dict = baseDict(doc, pageIndex, type, rect, { ...options, color });
  dict.set('Vertices', context.obj(vertices.flatMap(p => [p.x, p.y])));
  dict.set('BS', borderStyle(doc, bw, options.dashArray));
  if (options.interiorColor) dict.set('IC', colorArray(context, options.interiorColor));
  if (open && options.lineEndings)
    dict.set('LE', context.obj(options.lineEndings.map(e => PdfName.of(e))));
  const { res, op } = opacityResources(doc, options.opacity);
  const ops: string[] = op ? [op] : [];
  ops.push(...strokeSetup(color, bw, options.dashArray, options.interiorColor), '1 j');
  const path = vertices.map((p, i) => `${pt(p)} ${i ? 'l' : 'm'}`).join(' ');
  if (open) {
    ops.push(
      path,
      'S',
      '[] 0 d',
      ...endingsOps(vertices, options.lineEndings, size, !!options.interiorColor)
    );
  } else {
    ops.push(`${path} h`, options.interiorColor ? 'B' : 'S');
  }
  dict.set('AP', context.obj({ N: formXObject(context, bbox(rect), ops.join('\n'), res) }));
  return attach(doc, pageIndex, dict);
}
