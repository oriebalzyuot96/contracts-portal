/**
 * Outlines of DrawingML shapes as SVG path data in local pixels: the preset shapes SmartArt layouts
 * use most (ECMA-376 Part 1, 20.1.9.18 and the preset definitions), and custom geometry (20.1.9.8).
 */
import { kid, kids } from './drawing-color';

const ANGLE = 60000;
const rad = (a: number) => ((a / ANGLE) * Math.PI) / 180;
const f = (n: number) => n.toFixed(2);
const poly = (pts: [number, number][]) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('') + 'Z';

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
}

/** A band between two concentric elliptic arcs, clockwise from `start` by `sweep` (both in 60000ths of a degree). */
function band(w: number, h: number, start: number, sweep: number, thick: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const ix = Math.max(rx - thick, 0);
  const iy = Math.max(ry - thick, 0);
  const a0 = rad(start);
  const a1 = rad(start + sweep);
  const large = sweep > 180 * ANGLE ? 1 : 0;
  const p = (x: number, y: number, a: number) =>
    `${f(cx + x * Math.cos(a))} ${f(cy + y * Math.sin(a))}`;
  if (sweep >= 360 * ANGLE) {
    const mid = rad(start + sweep / 2);
    const outer = `A${f(rx)} ${f(ry)} 0 0 1 ${p(rx, ry, mid)}A${f(rx)} ${f(ry)} 0 0 1 ${p(rx, ry, a1)}`;
    const inner = `A${f(ix)} ${f(iy)} 0 0 0 ${p(ix, iy, mid)}A${f(ix)} ${f(iy)} 0 0 0 ${p(ix, iy, a0)}`;
    return `M${p(rx, ry, a0)}${outer}L${p(ix, iy, a1)}${inner}Z`;
  }
  return `M${p(rx, ry, a0)}A${f(rx)} ${f(ry)} 0 ${large} 1 ${p(rx, ry, a1)}L${p(ix, iy, a1)}A${f(ix)} ${f(iy)} 0 ${large} 0 ${p(ix, iy, a0)}Z`;
}

/** Adjust values of a geometry (a:avLst/a:gd with "val n" formulas), by name. */
export function adjustments(geom: Element | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const gd of kids(kid(geom, 'avLst')).concat(kids(kid(geom, 'gdLst')))) {
    const m = /^val\s+(-?\d+)/.exec(gd.getAttribute('fmla') ?? '');
    if (m) out.set(gd.getAttribute('name') ?? '', +m[1]);
  }
  return out;
}

export function presetPath(prst: string, w: number, h: number, adj: Map<string, number>): string {
  const ss = Math.min(w, h);
  const a = (name: string, d: number) => adj.get(name) ?? d;
  switch (prst) {
    case 'ellipse':
    case 'flowChartConnector':
      return ellipse(w / 2, h / 2, w / 2, h / 2);
    case 'roundRect':
    case 'flowChartAlternateProcess':
    case 'round2SameRect':
    case 'round1Rect':
    case 'snipRoundRect':
    case 'flowChartTerminator': {
      const r =
        prst === 'flowChartTerminator'
          ? ss / 2
          : Math.min((ss * a('adj', a('adj1', 16667))) / 100000, ss / 2);
      return `M${f(r)} 0H${f(w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(w)} ${f(r)}V${f(h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(w - r)} ${f(h)}H${f(r)}A${f(r)} ${f(r)} 0 0 1 0 ${f(h - r)}V${f(r)}A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0Z`;
    }
    case 'triangle':
    case 'flowChartExtract':
      return poly([
        [(w * a('adj', 50000)) / 100000, 0],
        [w, h],
        [0, h],
      ]);
    case 'rtTriangle':
      return poly([
        [0, 0],
        [w, h],
        [0, h],
      ]);
    case 'diamond':
    case 'flowChartDecision':
      return poly([
        [w / 2, 0],
        [w, h / 2],
        [w / 2, h],
        [0, h / 2],
      ]);
    case 'parallelogram':
    case 'flowChartInputOutput': {
      const x = (ss * a('adj', 25000)) / 100000;
      return poly([
        [x, 0],
        [w, 0],
        [w - x, h],
        [0, h],
      ]);
    }
    case 'trapezoid': {
      const x = (ss * a('adj', 25000)) / 100000;
      return poly([
        [0, h],
        [x, 0],
        [w - x, 0],
        [w, h],
      ]);
    }
    case 'pentagon':
      return poly([
        [w / 2, 0],
        [w, h * 0.382],
        [w * 0.809, h],
        [w * 0.191, h],
        [0, h * 0.382],
      ]);
    case 'hexagon': {
      const x = (ss * a('adj', 25000)) / 100000;
      return poly([
        [x, 0],
        [w - x, 0],
        [w, h / 2],
        [w - x, h],
        [x, h],
        [0, h / 2],
      ]);
    }
    case 'octagon': {
      const x = (ss * a('adj', 29289)) / 100000;
      return poly([
        [x, 0],
        [w - x, 0],
        [w, x],
        [w, h - x],
        [w - x, h],
        [x, h],
        [0, h - x],
        [0, x],
      ]);
    }
    case 'homePlate': {
      const x = w - (ss * a('adj', 50000)) / 100000;
      return poly([
        [0, 0],
        [x, 0],
        [w, h / 2],
        [x, h],
        [0, h],
      ]);
    }
    case 'chevron': {
      const x = (ss * a('adj', 50000)) / 100000;
      return poly([
        [0, 0],
        [w - x, 0],
        [w, h / 2],
        [w - x, h],
        [0, h],
        [x, h / 2],
      ]);
    }
    case 'rightArrow':
    case 'leftArrow': {
      const sh = (h * a('adj1', 50000)) / 100000;
      const hd = (ss * a('adj2', 50000)) / 100000;
      const pts: [number, number][] = [
        [0, h / 2 - sh / 2],
        [w - hd, h / 2 - sh / 2],
        [w - hd, 0],
        [w, h / 2],
        [w - hd, h],
        [w - hd, h / 2 + sh / 2],
        [0, h / 2 + sh / 2],
      ];
      return poly(prst === 'leftArrow' ? pts.map(([x, y]) => [w - x, y]) : pts);
    }
    case 'upArrow':
    case 'downArrow': {
      const sw = (w * a('adj1', 50000)) / 100000;
      const hd = (ss * a('adj2', 50000)) / 100000;
      const pts: [number, number][] = [
        [w / 2 - sw / 2, h],
        [w / 2 - sw / 2, hd],
        [0, hd],
        [w / 2, 0],
        [w, hd],
        [w / 2 + sw / 2, hd],
        [w / 2 + sw / 2, h],
      ];
      return poly(prst === 'downArrow' ? pts.map(([x, y]) => [x, h - y]) : pts);
    }
    case 'leftRightArrow': {
      const sh = (h * a('adj1', 50000)) / 100000;
      const hd = (ss * a('adj2', 50000)) / 100000;
      return poly([
        [0, h / 2],
        [hd, 0],
        [hd, h / 2 - sh / 2],
        [w - hd, h / 2 - sh / 2],
        [w - hd, 0],
        [w, h / 2],
        [w - hd, h],
        [w - hd, h / 2 + sh / 2],
        [hd, h / 2 + sh / 2],
        [hd, h],
      ]);
    }
    case 'plus':
    case 'mathPlus': {
      const x = (ss * a('adj', 25000)) / 100000;
      return poly([
        [0, x],
        [x, x],
        [x, 0],
        [w - x, 0],
        [w - x, x],
        [w, x],
        [w, h - x],
        [w - x, h - x],
        [w - x, h],
        [x, h],
        [x, h - x],
        [0, h - x],
      ]);
    }
    case 'donut': {
      const t = (ss * a('adj', 25000)) / 100000;
      return (
        ellipse(w / 2, h / 2, w / 2, h / 2) +
        ellipse(w / 2, h / 2, Math.max(w / 2 - t, 0), Math.max(h / 2 - t, 0))
      );
    }
    case 'blockArc': {
      const start = a('adj1', 10800000);
      const end = a('adj2', 0);
      return band(
        w,
        h,
        start,
        (end - start + 21600000) % 21600000 || 21600000,
        (ss * a('adj3', 25000)) / 100000
      );
    }
    case 'circularArrow':
    case 'leftCircularArrow': {
      const start = a('adj4', 10800000);
      const end = a('adj3', 20457681);
      return band(
        w,
        h,
        start,
        (end - start + 21600000) % 21600000 || 21600000,
        (ss * a('adj1', 12500)) / 100000
      );
    }
    case 'line':
    case 'straightConnector1':
    case 'bentConnector2':
      return `M0 0L${f(w)} ${f(h)}`;
    default:
      return `M0 0H${f(w)}V${f(h)}H0Z`;
  }
}

/** Custom geometry paths (a:custGeom/a:pathLst) scaled to the shape box. Guide names resolve through avLst/gdLst. */
export function customPath(geom: Element, w: number, h: number): string {
  const guides = adjustments(geom);
  let d = '';
  for (const path of kids(kid(geom, 'pathLst'))) {
    const pw = +(path.getAttribute('w') ?? 0) || w;
    const ph = +(path.getAttribute('h') ?? 0) || h;
    const sx = w / pw;
    const sy = h / ph;
    const v = (s: string | null) => (s && Number.isFinite(+s) ? +s : (guides.get(s ?? '') ?? 0));
    const pt = (el: Element | undefined): [number, number] => [
      v(el?.getAttribute('x') ?? null) * sx,
      v(el?.getAttribute('y') ?? null) * sy,
    ];
    let cur: [number, number] = [0, 0];
    for (const c of kids(path)) {
      const pts = kids(c)
        .filter(p => p.localName === 'pt')
        .map(pt);
      switch (c.localName) {
        case 'moveTo':
          cur = pts[0] ?? cur;
          d += `M${f(cur[0])} ${f(cur[1])}`;
          break;
        case 'lnTo':
          cur = pts[0] ?? cur;
          d += `L${f(cur[0])} ${f(cur[1])}`;
          break;
        case 'cubicBezTo':
          if (pts.length === 3) {
            d += `C${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' ')}`;
            cur = pts[2];
          }
          break;
        case 'quadBezTo':
          if (pts.length === 2) {
            d += `Q${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' ')}`;
            cur = pts[1];
          }
          break;
        case 'arcTo': {
          const wr = v(c.getAttribute('wR')) * sx;
          const hr = v(c.getAttribute('hR')) * sy;
          const st = v(c.getAttribute('stAng'));
          const sw = v(c.getAttribute('swAng'));
          const cx = cur[0] - wr * Math.cos(rad(st));
          const cy = cur[1] - hr * Math.sin(rad(st));
          const end: [number, number] = [
            cx + wr * Math.cos(rad(st + sw)),
            cy + hr * Math.sin(rad(st + sw)),
          ];
          d += `A${f(wr)} ${f(hr)} 0 ${Math.abs(sw) > 180 * ANGLE ? 1 : 0} ${sw > 0 ? 1 : 0} ${f(end[0])} ${f(end[1])}`;
          cur = end;
          break;
        }
        case 'close':
          d += 'Z';
          break;
        default:
          break;
      }
    }
  }
  return d || `M0 0H${f(w)}V${f(h)}H0Z`;
}
