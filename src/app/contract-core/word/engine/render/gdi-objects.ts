/** GDI object types, stock objects and matrix helpers shared by the EMF and WMF players ([MS-EMF] 2.1, 2.2). */
export type Matrix = [number, number, number, number, number, number];
export interface Pt {
  x: number;
  y: number;
}
export interface Pen {
  style: number;
  width: number;
  color: string;
}
export interface Brush {
  style: number;
  color: string;
  hatch: number;
  pattern: OffscreenCanvas | null;
}
export interface Font {
  height: number;
  escapement: number;
  weight: number;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  charset: number;
  face: string;
}
export type GdiObject =
  | { kind: 'pen'; pen: Pen }
  | { kind: 'brush'; brush: Brush }
  | { kind: 'font'; font: Font }
  | { kind: 'other' };

export interface Clip {
  path: Path2D;
  matrix: Matrix;
  rule: CanvasFillRule;
}

export interface Dc {
  mapMode: number;
  winOrg: Pt;
  winExt: Pt;
  vpOrg: Pt;
  vpExt: Pt;
  world: Matrix;
  pen: Pen;
  brush: Brush;
  font: Font;
  textColor: string;
  bkColor: string;
  bkMode: number;
  textAlign: number;
  fillRule: CanvasFillRule;
  pos: Pt;
  clip: Clip[];
  arcCcw: boolean;
}

export interface TextOptions {
  dx?: number[];
  rect?: [number, number, number, number];
  opaque?: boolean;
  clipped?: boolean;
  rtl?: boolean;
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
export const PS_NULL = 5;
export const BS_NULL = 1;
export const BS_HATCHED = 2;
export const TA_UPDATECP = 1;
export const TA_RTLREADING = 256;
export const OPAQUE = 2;
export const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;

/** m after n: applies n first. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function colorRef(v: number): string {
  return `rgb(${v & 255},${(v >>> 8) & 255},${(v >>> 16) & 255})`;
}

export const stockPen = (color: string, style = 0): Pen => ({ style, width: 0, color });
export const stockBrush = (color: string, style = 0): Brush => ({ style, color, hatch: 0, pattern: null });
export const DEFAULT_FONT: Font = { height: 0, escapement: 0, weight: 400, italic: false, underline: false, strike: false, charset: 0, face: 'Arial' };

/** GDI stock objects, by their index without the 0x80000000 flag ([MS-EMF] 2.1.31). */
export function stockObject(i: number): GdiObject | null {
  const grey = ['rgb(255,255,255)', 'rgb(192,192,192)', 'rgb(128,128,128)', 'rgb(64,64,64)', 'rgb(0,0,0)'];
  if (i <= 4) return { kind: 'brush', brush: stockBrush(grey[i]) };
  if (i === 5) return { kind: 'brush', brush: stockBrush('rgb(0,0,0)', BS_NULL) };
  if (i === 6) return { kind: 'pen', pen: stockPen('rgb(255,255,255)') };
  if (i === 7) return { kind: 'pen', pen: stockPen('rgb(0,0,0)') };
  if (i === 8) return { kind: 'pen', pen: stockPen('rgb(0,0,0)', PS_NULL) };
  if (i >= 10 && i <= 17 && i !== 15) return { kind: 'font', font: { ...DEFAULT_FONT, face: i === 10 || i === 11 || i === 16 ? 'Courier New' : 'Arial' } };
  if (i === 18) return { kind: 'brush', brush: stockBrush('rgb(255,255,255)') };
  if (i === 19) return { kind: 'pen', pen: stockPen('rgb(0,0,0)') };
  return null;
}

export function newDc(): Dc {
  return {
    mapMode: 1,
    winOrg: { x: 0, y: 0 },
    winExt: { x: 1, y: 1 },
    vpOrg: { x: 0, y: 0 },
    vpExt: { x: 1, y: 1 },
    world: IDENTITY,
    pen: stockPen('rgb(0,0,0)'),
    brush: stockBrush('rgb(255,255,255)'),
    font: DEFAULT_FONT,
    textColor: 'rgb(0,0,0)',
    bkColor: 'rgb(255,255,255)',
    bkMode: OPAQUE,
    textAlign: 0,
    fillRule: 'evenodd',
    pos: { x: 0, y: 0 },
    clip: [],
    arcCcw: true,
  };
}

export function hatchPattern(color: string, hatch: number, bk: string | null): OffscreenCanvas {
  const c = new OffscreenCanvas(8, 8);
  const g = c.getContext('2d')!;
  if (bk) {
    g.fillStyle = bk;
    g.fillRect(0, 0, 8, 8);
  }
  g.fillStyle = color;
  for (let i = 0; i < 8; i++) {
    if (hatch === 0 || hatch === 4) g.fillRect(i, 4, 1, 1);
    if (hatch === 1 || hatch === 4) g.fillRect(4, i, 1, 1);
    if (hatch === 2 || hatch === 5) g.fillRect(i, i, 1, 1);
    if (hatch === 3 || hatch === 5) g.fillRect(7 - i, i, 1, 1);
  }
  return c;
}

