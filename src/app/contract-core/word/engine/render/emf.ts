/**
 * Enhanced metafiles ([MS-EMF]). Plays the common GDI records onto a canvas; EMF+ records live in
 * comment records and are skipped, so dual EMF+ files draw from their EMF fallback.
 */
import { readDib } from './dib';
import { Brush, colorRef, Dc, GdiObject, GdiPlayer, IDENTITY, Matrix, multiply, Pt, stockObject } from './gdi';

const SIGNATURE = 0x464d4520;
/** Record types that put marks on the page. */
const DRAWING = new Set([2, 3, 4, 5, 6, 7, 8, 41, 42, 43, 44, 45, 46, 47, 54, 55, 56, 62, 63, 64, 71, 76, 77, 80, 81, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92]);

/** True when the bytes start with an EMR_HEADER record. */
export function isEmf(v: DataView): boolean {
  return v.byteLength >= 88 && v.getUint32(0, true) === 1 && v.getUint32(40, true) === SIGNATURE;
}

/** Page to device for the fixed map modes ([MS-EMF] 2.1.21 MapMode), as device units per page unit. */
function pageMatrix(dc: Dc, devPerMm: Pt): Matrix {
  const perMm: Record<number, number> = { 2: 0.1, 3: 0.01, 4: 0.254, 5: 0.0254, 6: 25.4 / 1440 };
  const mode = dc.mapMode;
  let sx = 1;
  let sy = 1;
  if (perMm[mode]) {
    sx = perMm[mode] * devPerMm.x;
    sy = -perMm[mode] * devPerMm.y;
  } else if (mode === 7 || mode === 8) {
    sx = dc.winExt.x ? dc.vpExt.x / dc.winExt.x : 1;
    sy = dc.winExt.y ? dc.vpExt.y / dc.winExt.y : 1;
    if (mode === 7) {
      const s = Math.min(Math.abs(sx), Math.abs(sy));
      sx = Math.sign(sx || 1) * s;
      sy = Math.sign(sy || 1) * s;
    }
  }
  return [sx, 0, 0, sy, dc.vpOrg.x - dc.winOrg.x * sx, dc.vpOrg.y - dc.winOrg.y * sy];
}

export function playEmf(bytes: Uint8Array, canvas: OffscreenCanvas): boolean {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!isEmf(v)) return false;
  const i32 = (o: number) => v.getInt32(o, true);
  const u32 = (o: number) => v.getUint32(o, true);
  const frame = [i32(24), i32(28), i32(32), i32(36)];
  const device = { x: i32(72), y: i32(76) };
  const mm = { x: i32(80), y: i32(84) };
  const devPerMm = { x: mm.x ? device.x / mm.x : 3.78, y: mm.y ? device.y / mm.y : 3.78 };
  // The frame is in 0.01 mm; convert it to device units and fit it to the canvas.
  let left = (frame[0] / 100) * devPerMm.x;
  let top = (frame[1] / 100) * devPerMm.y;
  let width = ((frame[2] - frame[0]) / 100) * devPerMm.x;
  let height = ((frame[3] - frame[1]) / 100) * devPerMm.y;
  if (!(width > 0 && height > 0)) {
    left = i32(8);
    top = i32(12);
    width = i32(16) - left + 1;
    height = i32(20) - top + 1;
  }
  if (!(width > 0 && height > 0)) return false;
  const sx = canvas.width / width;
  const sy = canvas.height / height;
  const output: Matrix = [sx, 0, 0, sy, -left * sx, -top * sy];
  const ctx = canvas.getContext('2d')!;
  const g = new GdiPlayer(ctx, output, (dc) => pageMatrix(dc, devPerMm));
  const objects = g.objects;
  let drew = false;

  const pointsL = (o: number, n: number): Pt[] => Array.from({ length: n }, (_, i) => ({ x: i32(o + i * 8), y: i32(o + i * 8 + 4) }));
  const pointsS = (o: number, n: number): Pt[] =>
    Array.from({ length: n }, (_, i) => ({ x: v.getInt16(o + i * 4, true), y: v.getInt16(o + i * 4 + 2, true) }));
  const rectL = (o: number): [number, number, number, number] => [i32(o), i32(o + 4), i32(o + 8), i32(o + 12)];
  const utf16 = (o: number, chars: number) => {
    let s = '';
    for (let i = 0; i < chars && o + i * 2 + 1 < v.byteLength; i++) s += String.fromCharCode(v.getUint16(o + i * 2, true));
    return s;
  };
  const regionRects = (o: number): number[][] => {
    const count = u32(o + 8);
    const out: number[][] = [];
    for (let i = 0; i < count && o + 32 + i * 16 + 16 <= v.byteLength; i++) out.push(rectL(o + 32 + i * 16));
    return out;
  };

  let p = 0;
  while (p + 8 <= v.byteLength) {
    const type = u32(p);
    const size = u32(p + 4);
    if (size < 8 || p + size > v.byteLength) break;
    const at = p + 8;
    const dc = g.dc;
    try {
      switch (type) {
        case 2: // POLYBEZIER
          g.bezier(pointsL(at + 20, u32(at + 16)));
          break;
        case 3: // POLYGON
        case 4: // POLYLINE
          g.poly(pointsL(at + 20, u32(at + 16)), type === 3, type === 3);
          break;
        case 5: // POLYBEZIERTO
        case 6: // POLYLINETO
          g.polyTo(pointsL(at + 20, u32(at + 16)), type === 5);
          break;
        case 7: // POLYPOLYLINE
        case 8: // POLYPOLYGON
        case 90: // POLYPOLYLINE16
        case 91: { // POLYPOLYGON16
          const n = u32(at + 16);
          const total = u32(at + 20);
          const counts = Array.from({ length: n }, (_, i) => u32(at + 24 + i * 4));
          const pts = type < 90 ? pointsL(at + 24 + n * 4, total) : pointsS(at + 24 + n * 4, total);
          const groups: Pt[][] = [];
          let k = 0;
          for (const c of counts) {
            groups.push(pts.slice(k, k + c));
            k += c;
          }
          g.polyPoly(groups, type === 8 || type === 91);
          break;
        }
        case 9: // SETWINDOWEXTEX
          dc.winExt = { x: i32(at), y: i32(at + 4) };
          break;
        case 10: // SETWINDOWORGEX
          dc.winOrg = { x: i32(at), y: i32(at + 4) };
          break;
        case 11: // SETVIEWPORTEXTEX
          dc.vpExt = { x: i32(at), y: i32(at + 4) };
          break;
        case 12: // SETVIEWPORTORGEX
          dc.vpOrg = { x: i32(at), y: i32(at + 4) };
          break;
        case 14: // EOF
          p = v.byteLength;
          continue;
        case 17: // SETMAPMODE
          dc.mapMode = u32(at);
          break;
        case 18: // SETBKMODE
          dc.bkMode = u32(at);
          break;
        case 19: // SETPOLYFILLMODE
          dc.fillRule = u32(at) === 2 ? 'nonzero' : 'evenodd';
          break;
        case 22: // SETTEXTALIGN
          dc.textAlign = u32(at);
          break;
        case 24: // SETTEXTCOLOR
          dc.textColor = colorRef(u32(at));
          break;
        case 25: // SETBKCOLOR
          dc.bkColor = colorRef(u32(at));
          break;
        case 27: // MOVETOEX
          g.moveTo(i32(at), i32(at + 4));
          break;
        case 29: // EXCLUDECLIPRECT
          g.excludeClip(...rectL(at));
          break;
        case 30: // INTERSECTCLIPRECT
          g.intersectClip(...rectL(at));
          break;
        case 31: // SCALEVIEWPORTEXTEX
        case 32: { // SCALEWINDOWEXTEX
          const key = type === 31 ? 'vpExt' : 'winExt';
          const e = dc[key];
          dc[key] = { x: (e.x * i32(at)) / (i32(at + 4) || 1), y: (e.y * i32(at + 8)) / (i32(at + 12) || 1) };
          break;
        }
        case 33: // SAVEDC
          g.save();
          break;
        case 34: // RESTOREDC
          g.restore(i32(at));
          break;
        case 35: // SETWORLDTRANSFORM
        case 36: { // MODIFYWORLDTRANSFORM
          const f = (o: number) => v.getFloat32(at + o, true);
          const x: Matrix = [f(0), f(4), f(8), f(12), f(16), f(20)];
          const mode = type === 35 ? 4 : u32(at + 24);
          if (mode === 1) dc.world = IDENTITY;
          else if (mode === 2) dc.world = multiply(dc.world, x);
          else if (mode === 3) dc.world = multiply(x, dc.world);
          else if (mode === 4) dc.world = x;
          break;
        }
        case 37: { // SELECTOBJECT
          const id = u32(at);
          g.select(id & 0x80000000 ? stockObject(id & 0x7fffffff) : objects.get(id));
          break;
        }
        case 38: // CREATEPEN
          objects.set(u32(at), { kind: 'pen', pen: { style: u32(at + 4), width: i32(at + 8), color: colorRef(u32(at + 16)) } });
          break;
        case 39: // CREATEBRUSHINDIRECT
          objects.set(u32(at), { kind: 'brush', brush: { style: u32(at + 4), color: colorRef(u32(at + 8)), hatch: u32(at + 12), pattern: null } });
          break;
        case 40: // DELETEOBJECT
          objects.delete(u32(at));
          break;
        case 41: { // ANGLEARC
          const cx = i32(at);
          const cy = i32(at + 4);
          const r = u32(at + 8);
          const a0 = (v.getFloat32(at + 12, true) * Math.PI) / 180;
          const a1 = a0 + (v.getFloat32(at + 16, true) * Math.PI) / 180;
          const keep = dc.arcCcw;
          dc.arcCcw = a1 > a0;
          g.arc(cx - r, cy - r, cx + r, cy + r, cx + r * Math.cos(a0), cy - r * Math.sin(a0), cx + r * Math.cos(a1), cy - r * Math.sin(a1), 'arcTo');
          dc.arcCcw = keep;
          break;
        }
        case 42: // ELLIPSE
          g.ellipse(...rectL(at));
          break;
        case 43: // RECTANGLE
          g.rectangle(...rectL(at));
          break;
        case 44: // ROUNDRECT
          g.rectangle(...rectL(at), i32(at + 16), i32(at + 20));
          break;
        case 45: // ARC
        case 46: // CHORD
        case 47: // PIE
        case 55: { // ARCTO
          const kind = type === 45 ? 'arc' : type === 46 ? 'chord' : type === 47 ? 'pie' : 'arcTo';
          g.arc(...rectL(at), i32(at + 16), i32(at + 20), i32(at + 24), i32(at + 28), kind);
          break;
        }
        case 54: // LINETO
          g.lineTo(i32(at), i32(at + 4));
          break;
        case 56: // POLYDRAW
        case 92: { // POLYDRAW16
          const n = u32(at + 16);
          const pts = type === 56 ? pointsL(at + 20, n) : pointsS(at + 20, n);
          const types = Array.from(bytes.subarray(at + 20 + n * (type === 56 ? 8 : 4), at + 20 + n * (type === 56 ? 9 : 5)));
          g.polyDraw(pts, types);
          break;
        }
        case 57: // SETARCDIRECTION
          dc.arcCcw = u32(at) !== 2;
          break;
        case 59: // BEGINPATH
          g.beginPath();
          break;
        case 60: // ENDPATH
          g.endPath();
          break;
        case 61: // CLOSEFIGURE
          g.closeFigure();
          break;
        case 62: // FILLPATH
        case 63: // STROKEANDFILLPATH
        case 64: // STROKEPATH
          g.paintPath(type !== 64, type !== 62);
          break;
        case 67: // SELECTCLIPPATH
          g.clipToPath(u32(at));
          break;
        case 68: // ABORTPATH
          g.path = null;
          break;
        case 71: { // FILLRGN
          const brush = objectBrush(u32(at + 20), objects);
          g.fillRects(regionRects(at + 24), brush, true);
          break;
        }
        case 75: { // EXTSELECTCLIPRGN
          const len = u32(at);
          g.regionClip(len ? regionRects(at + 8) : [], u32(at + 4));
          break;
        }
        case 76: // BITBLT
        case 77: { // STRETCHBLT
          const [x, y, w, h] = [i32(at + 16), i32(at + 20), i32(at + 24), i32(at + 28)];
          const rop = u32(at + 32);
          const offBmi = u32(at + 76);
          const cbBmi = u32(at + 80);
          if (!cbBmi) {
            g.patBlt(x, y, w, h, rop);
            break;
          }
          const bmp = readDib(v, p + offBmi, p + u32(at + 84), p + size);
          if (!bmp) break;
          const sw = type === 77 ? i32(at + 92) : w;
          const sh = type === 77 ? i32(at + 96) : h;
          g.bitmap(bmp, x, y, w, h, i32(at + 36), srcTop(bmp.height, bmp.topDown, i32(at + 40), sh), sw, sh, rop);
          break;
        }
        case 80: { // SETDIBITSTODEVICE
          const bmp = readDib(v, p + u32(at + 40), p + u32(at + 48), p + size);
          if (!bmp) break;
          const [w, h] = [i32(at + 32), i32(at + 36)];
          g.bitmap(bmp, i32(at + 16), i32(at + 20), w, h, i32(at + 24), srcTop(bmp.height, bmp.topDown, i32(at + 28), h), w, h, 0xcc0020);
          break;
        }
        case 81: { // STRETCHDIBITS
          const bmp = readDib(v, p + u32(at + 40), p + u32(at + 48), p + size);
          if (!bmp) break;
          const sh = i32(at + 36);
          g.bitmap(bmp, i32(at + 16), i32(at + 20), i32(at + 64), i32(at + 68), i32(at + 24), srcTop(bmp.height, bmp.topDown, i32(at + 28), sh), i32(at + 32), sh, u32(at + 60));
          break;
        }
        case 82: { // EXTCREATEFONTINDIRECTW
          const o = at + 4;
          let face = utf16(o + 28, 32);
          const nul = face.indexOf('\0');
          if (nul >= 0) face = face.slice(0, nul);
          objects.set(u32(at), {
            kind: 'font',
            font: {
              height: i32(o), escapement: i32(o + 8), weight: i32(o + 16), italic: !!v.getUint8(o + 20),
              underline: !!v.getUint8(o + 21), strike: !!v.getUint8(o + 22), charset: v.getUint8(o + 23), face,
            },
          });
          break;
        }
        case 83: // EXTTEXTOUTA
        case 84: { // EXTTEXTOUTW
          const t = at + 28;
          const chars = u32(t + 8);
          const options = u32(t + 16);
          if (options & 0x10) break; // ETO_GLYPH_INDEX: glyph ids, not characters
          const offString = u32(t + 12);
          const str = type === 84 ? utf16(p + offString, chars) : new TextDecoder('windows-1252').decode(bytes.subarray(p + offString, p + offString + chars));
          const offDx = u32(t + 36);
          const step = options & 0x2000 ? 8 : 4; // ETO_PDY stores x and y advances
          const dx = offDx && p + offDx + chars * step <= p + size ? Array.from({ length: chars }, (_, i) => i32(p + offDx + i * step)) : undefined;
          const rect = rectL(t + 20);
          const hasRect = !(options & 0x100) && rect[2] > rect[0] && rect[3] > rect[1];
          g.text(i32(t), i32(t + 4), str, {
            dx, rect: hasRect ? rect : undefined, opaque: !!(options & 2), clipped: !!(options & 4), rtl: !!(options & 0x80),
          });
          break;
        }
        case 85: // POLYBEZIER16
          g.bezier(pointsS(at + 20, u32(at + 16)));
          break;
        case 86: // POLYGON16
        case 87: // POLYLINE16
          g.poly(pointsS(at + 20, u32(at + 16)), type === 86, type === 86);
          break;
        case 88: // POLYBEZIERTO16
        case 89: // POLYLINETO16
          g.polyTo(pointsS(at + 20, u32(at + 16)), type === 88);
          break;
        case 93: // CREATEMONOBRUSH
        case 94: { // CREATEDIBPATTERNBRUSHPT
          const bmp = readDib(v, p + u32(at + 8), p + u32(at + 16), p + size);
          const pattern = bmp ? patternCanvas(bmp.width, bmp.height, bmp.data) : null;
          objects.set(u32(at), { kind: 'brush', brush: { style: 3, color: 'rgb(0,0,0)', hatch: 0, pattern } });
          break;
        }
        case 95: { // EXTCREATEPEN
          const o = at + 20;
          const style = u32(o + 8) === 1 ? 5 : u32(o);
          objects.set(u32(at), { kind: 'pen', pen: { style, width: u32(o + 4), color: colorRef(u32(o + 12)) } });
          break;
        }
        default:
          break;
      }
    } catch {
      // A malformed record is skipped; the rest of the picture still draws.
    }
    if (DRAWING.has(type)) drew = true;
    p += size;
  }
  return drew;
}

/** Converts a DIB source y (from the bottom for bottom-up bitmaps) to a row from the top. */
function srcTop(height: number, topDown: boolean, y: number, h: number): number {
  return topDown ? y : height - y - Math.abs(h);
}

function objectBrush(id: number, objects: Map<number, GdiObject>): Brush | null {
  const o = id & 0x80000000 ? stockObject(id & 0x7fffffff) : objects.get(id);
  return o?.kind === 'brush' ? o.brush : null;
}

function patternCanvas(w: number, h: number, data: Uint8ClampedArray): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return c;
}
