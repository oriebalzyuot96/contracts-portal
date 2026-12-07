/**
 * Writing a shape into a page as vector paths: the same outline, stroke, fill, dash and arrowhead
 * the canvas drawing has, as page-content operators in the page's own coordinates.
 */
import { formatNumber, type PdfPage } from '@contract-core/pdf-library';
import { fromViewSpace } from '@contract-core/pdf-library/content';
import { ShapeType } from '../../enums/shape-type.enum';
import { hexToRgb } from '../../pdf-text-edit';
import { isLinePreset, presetOutline } from '../shapes/shape-catalogue';
import { parseSvgPath } from '../shapes/svg-path';
import type { Point } from '../../types/shape-vector-point.types';
import type { VectorShape } from '../../models/shape-vector-vector-shape.model';

/** Control-point distance that makes a cubic Bézier quarter-circle. */
const KAPPA = 0.5522847498;
const ROUNDED_RADIUS = 18000;

class Path {
  readonly #ops: string[] = [];

  constructor(private readonly toPage: (x: number, y: number) => Point) {}

  get ops(): string[] {
    return this.#ops;
  }

  move(x: number, y: number): void {
    this.#ops.push(`${this.#pair(x, y)} m`);
  }

  line(x: number, y: number): void {
    this.#ops.push(`${this.#pair(x, y)} l`);
  }

  curve(c1: Point, c2: Point, to: Point): void {
    this.#ops.push(`${this.#pair(...c1)} ${this.#pair(...c2)} ${this.#pair(...to)} c`);
  }

  close(): void {
    this.#ops.push('h');
  }

  #pair(x: number, y: number): string {
    return this.toPage(x, y).map(formatNumber).join(' ');
  }
}

function corners(path: Path, x: number, y: number, w: number, h: number): void {
  path.move(x, y);
  path.line(x + w, y);
  path.line(x + w, y + h);
  path.line(x, y + h);
  path.close();
}

function rounded(path: Path, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const k = r * (1 - KAPPA);
  path.move(x + r, y);
  path.line(x + w - r, y);
  path.curve([x + w - k, y], [x + w, y + k], [x + w, y + r]);
  path.line(x + w, y + h - r);
  path.curve([x + w, y + h - k], [x + w - k, y + h], [x + w - r, y + h]);
  path.line(x + r, y + h);
  path.curve([x + k, y + h], [x, y + h - k], [x, y + h - r]);
  path.line(x, y + r);
  path.curve([x, y + k], [x + k, y], [x + r, y]);
  path.close();
}

function ellipse(path: Path, cx: number, cy: number, rx: number, ry: number): void {
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  path.move(cx + rx, cy);
  path.curve([cx + rx, cy + ky], [cx + kx, cy + ry], [cx, cy + ry]);
  path.curve([cx - kx, cy + ry], [cx - rx, cy + ky], [cx - rx, cy]);
  path.curve([cx - rx, cy - ky], [cx - kx, cy - ry], [cx, cy - ry]);
  path.curve([cx + kx, cy - ry], [cx + rx, cy - ky], [cx + rx, cy]);
  path.close();
}

const colour = (hex: string): string => Object.values(hexToRgb(hex)).map(formatNumber).join(' ');

/** The content operators drawing the shape on `page`. Empty when there is nothing to show. */
export function shapeOperators(page: PdfPage, shape: VectorShape): string[] {
  const ops = drawOperators(page, shape);
  const opacity = shape.style.opacity ?? 1;
  if (!ops.length || opacity >= 1) return ops;
  const state = page.context.obj({
    Type: 'ExtGState',
    ca: Math.max(0, opacity),
    CA: Math.max(0, opacity),
  });
  return [ops[0], `${page.addResource('ExtGState', 'GS', state).asString()} gs`, ...ops.slice(1)];
}

function drawOperators(page: PdfPage, shape: VectorShape): string[] {
  const { style, rect } = shape;
  const { width, height } = rect;
  const w = style.strokeWidth;
  const half = w / 2;
  const turn = (((style.rotation ?? 0) % 360) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const toPage = (x: number, y: number): Point => {
    const fx = style.flipH ? width - x : x;
    const fy = style.flipV ? height - y : y;
    const dx = fx - width / 2;
    const dy = fy - height / 2;
    const p = fromViewSpace(page, {
      x: rect.x + width / 2 + dx * cos - dy * sin,
      y: rect.y + height / 2 + dx * sin + dy * cos,
    });
    return [p.x, p.y];
  };
  const path = new Path(toPage);
  const stroked = w > 0;
  const presetted = !!style.preset;

  if (!presetted && (style.type === ShapeType.Line || style.type === ShapeType.Arrow)) {
    if (!stroked) return [];
    const y = height / 2;
    const head = style.type === ShapeType.Arrow ? Math.min(height / 2, Math.max(6, w * 4)) : 0;
    path.move(half, y);
    path.line(width - half - (head ? head * 0.6 : 0), y);
    const ops = [
      'q',
      `${colour(style.stroke)} RG`,
      `${formatNumber(w)} w`,
      '1 J',
      '1 j',
      ...(style.dashed ? [`[${formatNumber(w * 3)} ${formatNumber(w * 2)}] 0 d`] : []),
      ...path.ops,
      'S',
    ];
    if (head) {
      const tip = new Path(toPage);
      tip.move(width - half, y);
      tip.line(width - half - head, y - head / 2);
      tip.line(width - half - head, y + head / 2);
      tip.close();
      ops.push('[] 0 d', `${colour(style.stroke)} rg`, ...tip.ops, 'f');
    }
    ops.push('Q');
    return ops;
  }

  if (style.preset) {
    const inset = new Path((x, y) => toPage(x + half, y + half));
    const outline = parseSvgPath(
      presetOutline(style.preset, Math.max(1, width - w), Math.max(1, height - w), style.adjust)
    );
    for (const seg of outline) {
      if (seg.op === 'M') inset.move(...seg.pts[0]);
      else if (seg.op === 'L') inset.line(...seg.pts[0]);
      else if (seg.op === 'C') inset.curve(...seg.pts);
      else inset.close();
    }
    path.ops.push(...inset.ops);
  } else if (style.type === ShapeType.Rect) corners(path, half, half, width - w, height - w);
  else if (style.type === ShapeType.Rounded)
    rounded(
      path,
      half,
      half,
      width - w,
      height - w,
      (Math.min(width, height) * (style.adjust?.['adj'] ?? ROUNDED_RADIUS)) / 100000
    );
  else
    ellipse(
      path,
      width / 2,
      height / 2,
      Math.max(0.5, width / 2 - half),
      Math.max(0.5, height / 2 - half)
    );

  const fill = !!style.fill && !isLinePreset(style.preset);
  if (!fill && !stroked) return [];
  const ops = ['q'];
  if (fill) ops.push(`${colour(style.fill!)} rg`);
  if (stroked) {
    ops.push(`${colour(style.stroke)} RG`, `${formatNumber(w)} w`, '1 J', '1 j');
    if (style.dashed) ops.push(`[${formatNumber(w * 3)} ${formatNumber(w * 2)}] 0 d`);
  }
  ops.push(...path.ops, fill && stroked ? 'B' : fill ? 'f' : 'S', 'Q');
  return ops;
}

/** Draws the shape into the page's content as vector paths. */
export function writeVectorShape(page: PdfPage, shape: VectorShape): void {
  const ops = shapeOperators(page, shape);
  if (ops.length) page.pushOperators(...ops);
}
