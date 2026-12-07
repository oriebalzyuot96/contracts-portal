/** Windows metafiles ([MS-WMF]): the common records played through the shared GDI context. */
import { readDib } from './dib';
import { colorRef, Dc, GdiObject, GdiPlayer, Matrix, Pt } from './gdi';

const PLACEABLE = 0x9ac6cdd7;

const CHARSETS: Record<number, string> = {
  0: 'windows-1252', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254',
  163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874',
  238: 'windows-1250',
};

function headerAt(v: DataView): number {
  if (v.byteLength >= 40 && v.getUint32(0, true) === PLACEABLE) return 22;
  return 0;
}

export function isWmf(v: DataView): boolean {
  const h = headerAt(v);
  if (v.byteLength < h + 18) return false;
  const type = v.getUint16(h, true);
  return (type === 1 || type === 2) && v.getUint16(h + 2, true) === 9;
}

interface Frame {
  org: Pt;
  ext: Pt;
}

/** The picture frame: the placeable bounding box, or else the first window origin and extent. */
function findFrame(v: DataView, start: number, placeable: boolean): Frame | null {
  if (placeable) {
    const l = v.getInt16(6, true);
    const t = v.getInt16(8, true);
    const r = v.getInt16(10, true);
    const b = v.getInt16(12, true);
    if (r !== l && b !== t) return { org: { x: l, y: t }, ext: { x: r - l, y: b - t } };
  }
  let org: Pt = { x: 0, y: 0 };
  let ext: Pt | null = null;
  for (let p = start; p + 6 <= v.byteLength; ) {
    const size = v.getUint32(p, true) * 2;
    const fn = v.getUint16(p + 4, true);
    if (size < 6 || fn === 0) break;
    if (fn === 0x020b && !ext) org = { x: v.getInt16(p + 8, true), y: v.getInt16(p + 6, true) };
    if (fn === 0x020c) {
      ext = { x: v.getInt16(p + 8, true), y: v.getInt16(p + 6, true) };
      break;
    }
    p += size;
  }
  return ext && ext.x && ext.y ? { org, ext } : null;
}

export function playWmf(bytes: Uint8Array, canvas: OffscreenCanvas): boolean {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!isWmf(v)) return false;
  const head = headerAt(v);
  const start = head + v.getUint16(head + 2, true) * 2;
  const frame = findFrame(v, start, head > 0);
  if (!frame) return false;
  const output: Matrix = [
    canvas.width / frame.ext.x, 0, 0, canvas.height / frame.ext.y,
    (-frame.org.x * canvas.width) / frame.ext.x, (-frame.org.y * canvas.height) / frame.ext.y,
  ];
  // Window units are mapped onto the frame; the frame's own units are the "device" here.
  const page = (dc: Dc): Matrix => {
    const sx = dc.winExt.x ? frame.ext.x / dc.winExt.x : 1;
    const sy = dc.winExt.y ? frame.ext.y / dc.winExt.y : 1;
    return [sx, 0, 0, sy, frame.org.x - dc.winOrg.x * sx, frame.org.y - dc.winOrg.y * sy];
  };
  const g = new GdiPlayer(canvas.getContext('2d')!, output, page);
  g.dc.winOrg = frame.org;
  g.dc.winExt = frame.ext;
  const table: (GdiObject | null)[] = [];
  const add = (o: GdiObject) => {
    let i = table.indexOf(null);
    if (i < 0) i = table.length;
    table[i] = o;
  };
  let drew = false;

  for (let p = start; p + 6 <= v.byteLength; ) {
    const words = v.getUint32(p, true);
    const fn = v.getUint16(p + 4, true);
    const size = words * 2;
    if (fn === 0 || size < 6 || p + size > v.byteLength) break;
    const w = (i: number) => v.getInt16(p + 6 + i * 2, true);
    const uw = (i: number) => v.getUint16(p + 6 + i * 2, true);
    const u32 = (i: number) => v.getUint32(p + 6 + i * 2, true);
    const points = (o: number, n: number): Pt[] => Array.from({ length: n }, (_, k) => ({ x: v.getInt16(o + k * 4, true), y: v.getInt16(o + k * 4 + 2, true) }));
    const decode = (o: number, n: number) => new TextDecoder(CHARSETS[g.dc.font.charset] ?? 'windows-1252').decode(bytes.subarray(o, o + n));
    const dc = g.dc;
    try {
      switch (fn) {
        case 0x0201: dc.bkColor = colorRef(u32(0)); break;
        case 0x0102: dc.bkMode = uw(0); break;
        case 0x0103: dc.mapMode = uw(0); break;
        case 0x0106: dc.fillRule = uw(0) === 2 ? 'nonzero' : 'evenodd'; break;
        case 0x012e: dc.textAlign = uw(0); break;
        case 0x0209: dc.textColor = colorRef(u32(0)); break;
        case 0x020b: dc.winOrg = { x: w(1), y: w(0) }; break;
        case 0x020c: dc.winExt = { x: w(1), y: w(0) }; break;
        case 0x020f: dc.winOrg = { x: dc.winOrg.x + w(1), y: dc.winOrg.y + w(0) }; break;
        case 0x0410: dc.winExt = { x: (dc.winExt.x * w(3)) / (w(2) || 1), y: (dc.winExt.y * w(1)) / (w(0) || 1) }; break;
        case 0x0213: g.lineTo(w(1), w(0)); drew = true; break;
        case 0x0214: g.moveTo(w(1), w(0)); break;
        case 0x0415: g.excludeClip(w(3), w(2), w(1), w(0)); break;
        case 0x0416: g.intersectClip(w(3), w(2), w(1), w(0)); break;
        case 0x0817:
        case 0x081a:
        case 0x0830:
          g.arc(w(7), w(6), w(5), w(4), w(3), w(2), w(1), w(0), fn === 0x0817 ? 'arc' : fn === 0x081a ? 'pie' : 'chord');
          drew = true;
          break;
        case 0x0418: g.ellipse(w(3), w(2), w(1), w(0)); drew = true; break;
        case 0x041b: g.rectangle(w(3), w(2), w(1), w(0)); drew = true; break;
        case 0x061c: g.rectangle(w(5), w(4), w(3), w(2), w(1), w(0)); drew = true; break;
        case 0x001e: g.save(); break;
        case 0x0127: g.restore(w(0)); break;
        case 0x0324:
        case 0x0325:
          g.poly(points(p + 8, uw(0)), fn === 0x0324, fn === 0x0324);
          drew = true;
          break;
        case 0x0538: {
          const n = uw(0);
          const counts = Array.from({ length: n }, (_, k) => uw(1 + k));
          let o = p + 8 + n * 2;
          g.polyPoly(counts.map((c) => {
            const pts = points(o, c);
            o += c * 4;
            return pts;
          }), true);
          drew = true;
          break;
        }
        case 0x012d: g.select(table[uw(0)]); break;
        case 0x01f0: table[uw(0)] = null; break;
        case 0x02fa: add({ kind: 'pen', pen: { style: uw(0), width: w(1), color: colorRef(u32(3)) } }); break;
        case 0x02fc: add({ kind: 'brush', brush: { style: uw(0), color: colorRef(u32(1)), hatch: uw(3), pattern: null } }); break;
        case 0x02fb: {
          const end = p + size;
          let face = '';
          for (let o = p + 24; o < end && bytes[o]; o++) face += String.fromCharCode(bytes[o]);
          add({
            kind: 'font',
            font: {
              height: w(0), escapement: w(2), weight: w(4), italic: !!bytes[p + 16], underline: !!bytes[p + 17],
              strike: !!bytes[p + 18], charset: bytes[p + 19], face,
            },
          });
          break;
        }
        case 0x0142: {
          const bmp = readDib(v, p + 10, null, p + size);
          let pattern: OffscreenCanvas | null = null;
          if (bmp) {
            pattern = new OffscreenCanvas(bmp.width, bmp.height);
            pattern.getContext('2d')!.putImageData(new ImageData(bmp.data as Uint8ClampedArray<ArrayBuffer>, bmp.width, bmp.height), 0, 0);
          }
          add({ kind: 'brush', brush: { style: 3, color: 'rgb(0,0,0)', hatch: 0, pattern } });
          break;
        }
        case 0x00f7:
        case 0x01f9:
        case 0x06ff:
          add({ kind: 'other' });
          break;
        case 0x0521: {
          const n = uw(0);
          const after = p + 8 + n + (n & 1);
          g.text(v.getInt16(after + 2, true), v.getInt16(after, true), decode(p + 8, n));
          drew = true;
          break;
        }
        case 0x0a32: {
          const n = uw(2);
          const opts = uw(3);
          let o = p + 14;
          let rect: [number, number, number, number] | undefined;
          if (opts & 6) {
            rect = [v.getInt16(o, true), v.getInt16(o + 2, true), v.getInt16(o + 4, true), v.getInt16(o + 6, true)];
            o += 8;
          }
          const str = decode(o, n);
          o += n + (n & 1);
          const dx = o + n * 2 <= p + size && str.length === n ? Array.from({ length: n }, (_, k) => v.getInt16(o + k * 2, true)) : undefined;
          g.text(w(1), w(0), str, { dx, rect, opaque: !!(opts & 2), clipped: !!(opts & 4), rtl: !!(opts & 0x80) });
          drew = true;
          break;
        }
        case 0x061d: g.patBlt(w(5), w(4), w(3), w(2), u32(0)); drew = true; break;
        case 0x0940:
        case 0x0b41: {
          const stretch = fn === 0x0b41;
          const plain = words === (fn >> 8) + 3;
          const base = stretch ? 4 : 2;
          const sh = stretch ? w(2) : 0;
          const sw = stretch ? w(3) : 0;
          const ySrc = w(base);
          const xSrc = w(base + 1);
          const d = base + 2 + (plain ? 1 : 0);
          const [dh, dw, yd, xd] = [w(d), w(d + 1), w(d + 2), w(d + 3)];
          if (plain) {
            g.patBlt(xd, yd, dw, dh, u32(0));
          } else {
            const bmp = readDib(v, p + 6 + (d + 4) * 2, null, p + size);
            if (bmp) g.bitmap(bmp, xd, yd, dw, dh, xSrc, flip(bmp.height, bmp.topDown, ySrc, stretch ? sh : dh), stretch ? sw : dw, stretch ? sh : dh, u32(0));
          }
          drew = true;
          break;
        }
        case 0x0f43: {
          const bmp = readDib(v, p + 6 + 22, null, p + size);
          const sh = w(3);
          if (bmp) g.bitmap(bmp, w(10), w(9), w(8), w(7), w(6), flip(bmp.height, bmp.topDown, w(5), sh), w(4), sh, u32(0));
          drew = true;
          break;
        }
        case 0x0d33: {
          const bmp = readDib(v, p + 6 + 18, null, p + size);
          const [h, wd] = [w(5), w(6)];
          if (bmp) g.bitmap(bmp, w(8), w(7), wd, h, w(4), flip(bmp.height, bmp.topDown, w(3), h), wd, h, 0xcc0020);
          drew = true;
          break;
        }
        default:
          break;
      }
    } catch {
      // A malformed record is skipped.
    }
    p += size;
  }
  return drew;
}

function flip(height: number, topDown: boolean, y: number, h: number): number {
  return topDown ? y : height - y - Math.abs(h);
}
