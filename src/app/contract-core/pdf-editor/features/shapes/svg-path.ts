import type { PathSegment } from '../../types/shapes-path-segment.types';

const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi;
const ARGS: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

/** A circular or elliptic arc as cubic Béziers (SVG implementation notes, F.6.5). */
function arcToCubics(
  [x1, y1]: [number, number],
  rx: number,
  ry: number,
  rotation: number,
  large: boolean,
  sweep: boolean,
  [x2, y2]: [number, number]
): PathSegment[] {
  if ((x1 === x2 && y1 === y2) || rx === 0 || ry === 0)
    return x1 === x2 && y1 === y2 ? [] : [{ op: 'L', pts: [[x2, y2]] }];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const scale = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (scale > 1) {
    rx *= Math.sqrt(scale);
    ry *= Math.sqrt(scale);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * y1p) / ry;
  const cyp = (-k * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const start = angle(1, 0, ux, uy);
  let delta = angle(ux, uy, vx, vy);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / parts;
  const t = (4 / 3) * Math.tan(step / 4);
  const out: PathSegment[] = [];
  const point = (a: number): [number, number] => {
    const ex = rx * Math.cos(a);
    const ey = ry * Math.sin(a);
    return [cx + cos * ex - sin * ey, cy + sin * ex + cos * ey];
  };
  const derivative = (a: number): [number, number] => {
    const ex = -rx * Math.sin(a);
    const ey = ry * Math.cos(a);
    return [cos * ex - sin * ey, sin * ex + cos * ey];
  };
  for (let i = 0; i < parts; i++) {
    const a0 = start + i * step;
    const a1 = a0 + step;
    const p0 = point(a0);
    const p1 = i === parts - 1 ? ([x2, y2] as [number, number]) : point(a1);
    const d0 = derivative(a0);
    const d1 = derivative(a1);
    out.push({
      op: 'C',
      pts: [[p0[0] + t * d0[0], p0[1] + t * d0[1]], [p1[0] - t * d1[0], p1[1] - t * d1[1]], p1],
    });
  }
  return out;
}

/**
 * SVG path data as absolute move, line, cubic and close segments: relative commands made absolute,
 * H and V as lines, quadratics raised to cubics, arcs split into cubics. Throws on malformed data.
 */
export function parseSvgPath(d: string): PathSegment[] {
  const tokens: (string | number)[] = [...d.matchAll(TOKEN)].map(m => m[1] ?? Number(m[2]));
  const out: PathSegment[] = [];
  let i = 0;
  let cmd = '';
  let cur: [number, number] = [0, 0];
  let start: [number, number] = [0, 0];
  let lastCtrl: [number, number] | null = null;
  const take = (n: number): number[] => {
    const args = tokens.slice(i, i + n);
    if (args.length < n || args.some(a => typeof a !== 'number')) throw new Error('malformed path');
    i += n;
    return args as number[];
  };
  while (i < tokens.length) {
    if (typeof tokens[i] === 'string') cmd = tokens[i++] as string;
    else if (!cmd) throw new Error('malformed path');
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    const n = ARGS[upper];
    if (upper === 'Z') {
      out.push({ op: 'Z', pts: [] });
      cur = start;
      lastCtrl = null;
      continue;
    }
    const a = take(n);
    const ox = rel ? cur[0] : 0;
    const oy = rel ? cur[1] : 0;
    let nextCtrl: [number, number] | null = null;
    switch (upper) {
      case 'M': {
        cur = [a[0] + ox, a[1] + oy];
        start = cur;
        out.push({ op: 'M', pts: [cur] });
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L':
        cur = [a[0] + ox, a[1] + oy];
        out.push({ op: 'L', pts: [cur] });
        break;
      case 'H':
        cur = [a[0] + ox, cur[1]];
        out.push({ op: 'L', pts: [cur] });
        break;
      case 'V':
        cur = [cur[0], a[0] + oy];
        out.push({ op: 'L', pts: [cur] });
        break;
      case 'C':
      case 'S': {
        const c1: [number, number] =
          upper === 'C'
            ? [a[0] + ox, a[1] + oy]
            : lastCtrl
              ? [2 * cur[0] - lastCtrl[0], 2 * cur[1] - lastCtrl[1]]
              : cur;
        const o = upper === 'C' ? 2 : 0;
        const c2: [number, number] = [a[o] + ox, a[o + 1] + oy];
        const end: [number, number] = [a[o + 2] + ox, a[o + 3] + oy];
        out.push({ op: 'C', pts: [c1, c2, end] });
        nextCtrl = c2;
        cur = end;
        break;
      }
      case 'Q':
      case 'T': {
        const q: [number, number] =
          upper === 'Q'
            ? [a[0] + ox, a[1] + oy]
            : lastCtrl
              ? [2 * cur[0] - lastCtrl[0], 2 * cur[1] - lastCtrl[1]]
              : cur;
        const o = upper === 'Q' ? 2 : 0;
        const end: [number, number] = [a[o] + ox, a[o + 1] + oy];
        out.push({
          op: 'C',
          pts: [
            [cur[0] + (2 / 3) * (q[0] - cur[0]), cur[1] + (2 / 3) * (q[1] - cur[1])],
            [end[0] + (2 / 3) * (q[0] - end[0]), end[1] + (2 / 3) * (q[1] - end[1])],
            end,
          ],
        });
        nextCtrl = q;
        cur = end;
        break;
      }
      case 'A': {
        const end: [number, number] = [a[5] + ox, a[6] + oy];
        out.push(...arcToCubics(cur, a[0], a[1], a[2], a[3] !== 0, a[4] !== 0, end));
        cur = end;
        break;
      }
    }
    lastCtrl = nextCtrl;
  }
  return out;
}
