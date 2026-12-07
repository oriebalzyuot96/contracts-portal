import { box } from './objects';
import { contourOf, presetOf, wrapPolygonElement } from './wrap-polygon';
import { Rect } from './xform';

/** A wrap point as fractions of the object's unturned box; it may lie outside it. */
export type WrapPoint = [number, number];

const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_POINTS = 3;
const SAME = 1e-6;
const WRAPS_WITH_POLYGON = ['wrapTight', 'wrapThrough'];

/** The points of a contour without the closing point Word repeats at the end. */
export function openContour(points: readonly WrapPoint[]): WrapPoint[] {
  const list = points.map((p): WrapPoint => [p[0], p[1]]);
  const first = list[0];
  const last = list[list.length - 1];
  if (list.length > MIN_POINTS && Math.abs(first[0] - last[0]) < SAME && Math.abs(first[1] - last[1]) < SAME) list.pop();
  return list;
}

/** The wrap points to start editing from: the object's own, else the outline of its shape. */
export function wrapPointsOf(run: Element, polygon: readonly WrapPoint[] | null): WrapPoint[] {
  return openContour(polygon?.length ? polygon : contourOf(presetOf(run)));
}

/** A copy of a tight or through wrapped run with these wrap points, marked as edited; other runs come back unchanged. */
export function withWrapPoints(source: Element, points: readonly WrapPoint[]): Element {
  const run = source.cloneNode(true) as Element;
  const wrap = Array.from(box(run)?.children ?? []).find((c) => WRAPS_WITH_POLYGON.includes(c.localName));
  if (!wrap || points.length < MIN_POINTS) return run;
  const poly = wrapPolygonElement(wrap.ownerDocument, points.map((p): WrapPoint => [p[0], p[1]]));
  poly.setAttribute('edited', '1');
  for (const old of Array.from(wrap.children)) if (old.localName === 'wrapPolygon') wrap.removeChild(old);
  wrap.insertBefore(poly, wrap.firstChild);
  return run;
}

/** The index of the edge (from point i to the next) nearest to `at`. */
export function nearestEdge(points: readonly WrapPoint[], at: WrapPoint): number {
  let best = 0;
  let bestDist = Infinity;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / len)) : 0;
    const dist = (at[0] - a[0] - t * dx) ** 2 + (at[1] - a[1] - t * dy) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return best;
}

export interface WrapPointsHost {
  /** The page's overlay, which the outline and its handles are drawn on. */
  overlay: HTMLElement;
  pageEl: HTMLElement;
  /** The object's unturned box on the page, in page pixels. */
  box: Rect;
  /** The object's rotation in degrees. */
  rot: number;
  points: WrapPoint[];
  /** The points after a drag, an added point or a removed one. */
  commit(points: WrapPoint[]): void;
  /** Escape, or a press on the pages away from the outline. */
  exit(): void;
}

/**
 * Word's Edit Wrap Points on the page: the wrap outline with a handle on each point. Dragging a
 * handle moves its point, a press on the outline adds one there, and Ctrl+click on a handle removes
 * it. Each change is handed to the host when the pointer is released.
 */
export class WrapPointsEditor {
  private root: HTMLElement | null = null;
  private outline: SVGPolygonElement | null = null;
  private points: WrapPoint[];
  private dragging = false;
  private readonly offs: (() => void)[] = [];

  constructor(private readonly host: WrapPointsHost) {
    this.points = host.points.map((p): WrapPoint => [p[0], p[1]]);
  }

  get busy(): boolean {
    return this.dragging;
  }

  mount(): void {
    const { box: b, rot, overlay } = this.host;
    const root = document.createElement('div');
    root.className = 'dx-wrap-points';
    root.dataset['testid'] = 'wrap-points';
    root.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px${rot ? `;transform:rotate(${rot}deg)` : ''}`;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'dx-wrap-outline');
    this.outline = document.createElementNS(SVG_NS, 'polygon');
    this.outline.addEventListener('pointerdown', (e) => this.addPoint(e));
    svg.appendChild(this.outline);
    root.appendChild(svg);
    overlay.appendChild(root);
    this.root = root;
    this.draw();
    // Only a press on the pages leaves: the toolbar's own switch must still find the mode on.
    const pages = this.host.pageEl.parentElement;
    const away = (e: Event) => {
      const target = e.target as Node;
      if (!this.dragging && !root.contains(target) && pages?.contains(target)) this.host.exit();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.host.exit();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    this.offs.push(
      () => document.removeEventListener('pointerdown', away, true),
      () => document.removeEventListener('keydown', key, true),
    );
  }

  destroy(): void {
    for (const off of this.offs.splice(0)) off();
    this.root?.remove();
    this.root = this.outline = null;
  }

  private draw(): void {
    const { box: b } = this.host;
    if (!this.root || !this.outline) return;
    this.outline.setAttribute('points', this.points.map(([x, y]) => `${x * b.w},${y * b.h}`).join(' '));
    for (const old of Array.from(this.root.querySelectorAll('.dx-wrap-point'))) old.remove();
    this.points.forEach(([x, y], i) => {
      const h = document.createElement('div');
      h.className = 'dx-wrap-point';
      h.dataset['testid'] = `wrap-point-${i}`;
      h.style.left = `${x * b.w}px`;
      h.style.top = `${y * b.h}px`;
      h.addEventListener('pointerdown', (e) => this.pressPoint(e, i));
      this.root!.appendChild(h);
    });
  }

  /** The pointer's place as fractions of the unturned box. */
  private local(e: { clientX: number; clientY: number }): WrapPoint {
    const { box: b, rot, pageEl } = this.host;
    const pr = pageEl.getBoundingClientRect();
    const scale = pageEl.offsetWidth && pr.width ? pr.width / pageEl.offsetWidth : 1;
    const px = (e.clientX - pr.left) / scale;
    const py = (e.clientY - pr.top) / scale;
    const mx = b.x + b.w / 2;
    const my = b.y + b.h / 2;
    const a = (-rot * Math.PI) / 180;
    const x = mx + (px - mx) * Math.cos(a) - (py - my) * Math.sin(a);
    const y = my + (px - mx) * Math.sin(a) + (py - my) * Math.cos(a);
    return [b.w ? (x - b.x) / b.w : 0, b.h ? (y - b.y) / b.h : 0];
  }

  private pressPoint(e: PointerEvent, index: number): void {
    e.preventDefault();
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) {
      if (this.points.length <= MIN_POINTS) return;
      this.points.splice(index, 1);
      return this.host.commit(this.points);
    }
    this.drag(index);
  }

  private addPoint(e: PointerEvent): void {
    e.preventDefault();
    e.stopPropagation();
    const at = this.local(e);
    const index = nearestEdge(this.points, at) + 1;
    this.points.splice(index, 0, at);
    this.draw();
    this.drag(index, true);
  }

  private drag(index: number, changed = false): void {
    this.dragging = true;
    let moved = changed;
    const move = (e: PointerEvent) => {
      this.points[index] = this.local(e);
      moved = true;
      this.draw();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      this.dragging = false;
      if (moved) this.host.commit(this.points);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
}
