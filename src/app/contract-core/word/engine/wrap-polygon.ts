/** Contours for tight and through text wrapping (wp:wrapPolygon, 20.4.2.18), in 21600 units of the object's box. */
import { A_NS, WP_NS } from './xml';

const FULL = 21600;
const RECT: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const ELLIPSE_POINTS = 32;

const POLYGONS: Record<string, [number, number][]> = {
  triangle: [
    [0.5, 0],
    [1, 1],
    [0, 1],
  ],
  rtTriangle: [
    [0, 0],
    [1, 1],
    [0, 1],
  ],
  diamond: [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5],
  ],
  pentagon: [
    [0.5, 0],
    [1, 0.38],
    [0.81, 1],
    [0.19, 1],
    [0, 0.38],
  ],
  hexagon: [
    [0.25, 0],
    [0.75, 0],
    [1, 0.5],
    [0.75, 1],
    [0.25, 1],
    [0, 0.5],
  ],
  octagon: [
    [0.29, 0],
    [0.71, 0],
    [1, 0.29],
    [1, 0.71],
    [0.71, 1],
    [0.29, 1],
    [0, 0.71],
    [0, 0.29],
  ],
};

/** The contour of a preset shape as fractions of its box; shapes without a known outline, and pictures, get the box. */
export function contourOf(prst: string | null): [number, number][] {
  if (prst === 'ellipse')
    return Array.from({ length: ELLIPSE_POINTS }, (_, i) => {
      const a = (i / ELLIPSE_POINTS) * 2 * Math.PI;
      return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)];
    });
  return POLYGONS[prst ?? ''] ?? RECT;
}

/** The preset geometry name of the shape a drawing run holds, or null for a picture or a freeform. */
export function presetOf(run: Element): string | null {
  return run.getElementsByTagNameNS(A_NS, 'prstGeom')[0]?.getAttribute('prst') ?? null;
}

/** A wp:wrapPolygon for the contour: the start, a line to each other point, and a line back to the start. */
export function wrapPolygonElement(doc: Document, contour: [number, number][]): Element {
  const poly = doc.createElementNS(WP_NS, 'wp:wrapPolygon');
  poly.setAttribute('edited', '0');
  const at = (name: string, [x, y]: [number, number]) => {
    const el = doc.createElementNS(WP_NS, 'wp:' + name);
    el.setAttribute('x', String(Math.round(x * FULL)));
    el.setAttribute('y', String(Math.round(y * FULL)));
    poly.appendChild(el);
  };
  at('start', contour[0]);
  for (const point of contour.slice(1)) at('lineTo', point);
  at('lineTo', contour[0]);
  return poly;
}
