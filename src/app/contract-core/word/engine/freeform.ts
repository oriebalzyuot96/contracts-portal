/**
 * Freeform drawing: a list of points as a closed polygon, an open polyline or a smooth curve, written
 * as a DrawingML custom geometry (a:custGeom), and the path of a custom geometry read back as SVG
 * path data scaled to a 100 by 100 box.
 */
import { kids } from './xml';
import { EMU } from './objects';

export type FreeformKind = 'polygon' | 'polyline' | 'curve' | 'closedCurve';

export interface DrawPoint {
  x: number;
  y: number;
}

export interface FreeformPath {
  /** Path data in a 100 by 100 box: M, L, C and Z with absolute coordinates. */
  d: string;
  /** No closing segment: the shape has an outline but no fill. */
  open: boolean;
}

type Segment =
  | { op: 'M' | 'L'; pts: [DrawPoint] }
  | { op: 'C'; pts: [DrawPoint, DrawPoint, DrawPoint] }
  | { op: 'Z'; pts: [] };

const SIZE = 100;
const SMOOTHING = 6;
const MIN_POINTS: Record<FreeformKind, number> = { polygon: 3, polyline: 2, curve: 2, closedCurve: 3 };

export const isClosedKind = (kind: FreeformKind) => kind === 'polygon' || kind === 'closedCurve';
export const enoughPoints = (points: readonly DrawPoint[], kind: FreeformKind) =>
  points.length >= MIN_POINTS[kind];

/** Cubic segments through the points (Catmull-Rom), wrapping round for a closed curve. */
function curveSegments(points: readonly DrawPoint[], closed: boolean): Segment[] {
  const count = points.length;
  const at = (i: number) =>
    closed ? points[(i + count) % count] : points[Math.min(count - 1, Math.max(0, i))];
  const segments: Segment[] = [{ op: 'M', pts: [points[0]] }];
  const last = closed ? count : count - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    segments.push({
      op: 'C',
      pts: [
        { x: p1.x + (p2.x - p0.x) / SMOOTHING, y: p1.y + (p2.y - p0.y) / SMOOTHING },
        { x: p2.x - (p3.x - p1.x) / SMOOTHING, y: p2.y - (p3.y - p1.y) / SMOOTHING },
        p2,
      ],
    });
  }
  if (closed) segments.push({ op: 'Z', pts: [] });
  return segments;
}

function segmentsOf(points: readonly DrawPoint[], kind: FreeformKind): Segment[] {
  if (kind === 'curve' || kind === 'closedCurve') return curveSegments(points, kind === 'closedCurve');
  const segments = points.map((p, i): Segment => ({ op: i ? 'L' : 'M', pts: [p] }));
  if (kind === 'polygon') segments.push({ op: 'Z', pts: [] });
  return segments;
}

export interface FreeformGeometry {
  /** Size of the points' bounding box in pixels (at least 1). */
  w: number;
  h: number;
  /** The a:custGeom element's XML, in EMU. */
  geometry: string;
  /** Whether the shape has no fill. */
  open: boolean;
  /** Where the bounding box starts, in the points' own pixels. */
  left: number;
  top: number;
}

export function freeformGeometry(points: readonly DrawPoint[], kind: FreeformKind): FreeformGeometry {
  const left = Math.min(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y));
  const w = Math.max(1, Math.max(...points.map(p => p.x)) - left);
  const h = Math.max(1, Math.max(...points.map(p => p.y)) - top);
  const pt = (p: DrawPoint) =>
    `<a:pt x="${Math.round((p.x - left) * EMU)}" y="${Math.round((p.y - top) * EMU)}"/>`;
  const names = { M: 'moveTo', L: 'lnTo', C: 'cubicBezTo' } as const;
  const body = segmentsOf(points, kind)
    .map(s =>
      s.op === 'Z' ? '<a:close/>' : `<a:${names[s.op]}>${s.pts.map(pt).join('')}</a:${names[s.op]}>`
    )
    .join('');
  const open = !isClosedKind(kind);
  const pathW = Math.round(w * EMU);
  const pathH = Math.round(h * EMU);
  const geometry = `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${pathW}" h="${pathH}"${open ? ' fill="none"' : ''}>${body}</a:path></a:pathLst></a:custGeom>`;
  return { w, h, geometry, open, left, top };
}

/** The points as SVG for a preview, in the drawing's own pixels. */
export function freeformSvg(
  points: readonly DrawPoint[],
  kind: FreeformKind,
  width: number,
  height: number,
  colors: { line: string; fill: string }
): string {
  const n = (v: number) => String(Math.round(v * 10) / 10);
  const dots = points
    .map(p => `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="3" fill="${colors.line}"/>`)
    .join('');
  let shape = '';
  if (points.length >= 2) {
    const d = segmentsOf(points, kind)
      .map(s => (s.op === 'Z' ? 'Z' : `${s.op}${s.pts.map(p => `${n(p.x)} ${n(p.y)}`).join(' ')}`))
      .join(' ');
    const fill = isClosedKind(kind) ? colors.fill : 'none';
    shape = `<path d="${d}" fill="${fill}" stroke="${colors.line}" stroke-width="2"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${shape}${dots}</svg>`;
}

const num = (el: Element | undefined, a: string) => Number(el?.getAttribute(a));
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Path data of a custom geometry the editor can draw, or null when it holds none. */
export function readCustomPath(custGeom: Element | undefined): FreeformPath | null {
  const list = kids(custGeom).find(c => c.localName === 'pathLst');
  const paths = kids(list).filter(c => c.localName === 'path');
  if (!paths.length) return null;
  const parts: string[] = [];
  let open = true;
  for (const path of paths) {
    const [pw, ph] = [num(path, 'w'), num(path, 'h')];
    if (!(pw > 0) || !(ph > 0)) return null;
    const xy = (el: Element): [number, number] => [
      round((num(el, 'x') / pw) * SIZE),
      round((num(el, 'y') / ph) * SIZE),
    ];
    let current: [number, number] = [0, 0];
    let closed = false;
    for (const cmd of kids(path)) {
      const p = kids(cmd)
        .filter(c => c.localName === 'pt')
        .map(xy);
      if (cmd.localName === 'moveTo' && p.length === 1) {
        parts.push(`M${p[0].join(' ')}`);
        current = p[0];
      } else if (cmd.localName === 'lnTo' && p.length === 1) {
        parts.push(`L${p[0].join(' ')}`);
        current = p[0];
      } else if (cmd.localName === 'cubicBezTo' && p.length === 3) {
        parts.push(`C${p.map(q => q.join(' ')).join(' ')}`);
        current = p[2];
      } else if (cmd.localName === 'quadBezTo' && p.length === 2) {
        const [q, e] = p;
        const third = (a: number, b: number) => round(a + ((b - a) * 2) / 3);
        parts.push(
          `C${third(current[0], q[0])} ${third(current[1], q[1])} ${third(e[0], q[0])} ${third(e[1], q[1])} ${e[0]} ${e[1]}`
        );
        current = e;
      } else if (cmd.localName === 'close') {
        parts.push('Z');
        closed = true;
      }
    }
    if (closed && path.getAttribute('fill') !== 'none') open = false;
  }
  return parts.length ? { d: parts.join(' '), open } : null;
}

/** Path data in the 100 by 100 box as PDF path operators for a w by h box. */
export function pathOperators(d: string, w: number, h: number): string {
  const n = (v: number) => String(round(v));
  const ops: Record<string, string> = { M: 'm', L: 'l', C: 'c', Z: 'h' };
  return d
    .split(/(?=[MLCZ])/)
    .map(part => {
      const nums = part
        .slice(1)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(Number);
      const scaled = nums.map((v, i) => n(i % 2 ? (v / SIZE) * h : (v / SIZE) * w));
      return [...scaled, ops[part[0]]].join(' ');
    })
    .join(' ');
}
