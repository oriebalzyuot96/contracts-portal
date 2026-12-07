/**
 * Rotation and flips of a drawing object (a:xfrm rot, flipH, flipV; ECMA-376 Part 1, 20.1.7.6).
 * Angles are degrees, clockwise, about the centre of the object's unrotated box.
 */
import { A_NS } from './xml';

export interface XForm {
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

export const NO_XFORM: XForm = { rot: 0, flipH: false, flipV: false };

const on = (v: string | null) => v === '1' || v === 'true';

export function readXform(xfrm: Element | null | undefined): XForm {
  if (!xfrm) return NO_XFORM;
  return { rot: normal(+(xfrm.getAttribute('rot') ?? 0) / 60000 || 0), flipH: on(xfrm.getAttribute('flipH')), flipV: on(xfrm.getAttribute('flipV')) };
}

/** An angle in [0, 360). */
export const normal = (deg: number) => ((deg % 360) + 360) % 360;

/** The shape properties' transform of the object a drawing holds: picture, shape or group (20.4.2.x). */
export function mainXfrm(box: Element | null): Element | null {
  const data = box?.getElementsByTagNameNS(A_NS, 'graphicData')[0];
  const obj = data?.firstElementChild;
  const props = obj && Array.from(obj.children).find((c) => c.localName === 'spPr' || c.localName === 'grpSpPr');
  return (props && Array.from(props.children).find((c) => c.namespaceURI === A_NS && c.localName === 'xfrm')) ?? null;
}

/** Size of the box a w × h rectangle turned by `deg` needs. */
export function turnedSize(w: number, h: number, deg: number): { w: number; h: number } {
  if (!deg) return { w, h };
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { w: w * c + h * s, h: w * s + h * c };
}

/** CSS transform for an element whose transform origin is its centre. */
export function xformCss(x: XForm): string {
  let t = x.rot ? `rotate(${x.rot}deg)` : '';
  if (x.flipH || x.flipV) t += ` scale(${x.flipH ? -1 : 1},${x.flipV ? -1 : 1})`;
  return t.trim();
}

/** A point turned by `deg` about (cx, cy). */
export function turnPoint(x: number, y: number, cx: number, cy: number, deg: number): { x: number; y: number } {
  const a = (deg * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
