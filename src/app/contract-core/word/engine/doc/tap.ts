import { Bytes } from './bytes';
import { Border, brc, brc80, Shading, shd, shd80 } from './common';
import { sprms } from './sprm';

/** One cell of a row as TC80 and the cell sprms describe it. */
export interface Tc {
  firstMerged: boolean;
  merged: boolean;
  vMerge: 'restart' | 'continue' | null;
  vAlign: string | null;
  noWrap: boolean;
  borders: Partial<Record<'top' | 'left' | 'bottom' | 'right', Border | null>>;
  shd: Shading | null;
  width: { w: number; type: string } | null;
}

/** Row properties ([MS-DOC] 2.9.308): cell edges, cells, borders and the row's own settings. */
export interface Tap {
  centers: number[];
  cells: Tc[];
  gapHalf: number;
  bidi: boolean;
  jc: string | null;
  height: number;
  header: boolean;
  cantSplit: boolean;
  borders: Partial<Record<'top' | 'left' | 'bottom' | 'right' | 'insideH' | 'insideV', Border | null>>;
  width: { w: number; type: string } | null;
  autofit: boolean;
  cellMargins: Partial<Record<'top' | 'left' | 'bottom' | 'right', number>>;
  /** sprmTWidthIndent: the table indent of Word 2002 and later, when present. */
  indent: number | null;
}

const FTS = ['nil', 'auto', 'pct', 'dxa'];
const V_ALIGN = ['top', 'center', 'bottom'];
const SIDES = ['top', 'left', 'bottom', 'right'] as const;
const TABLE_SIDES = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'] as const;

const newTc = (): Tc => ({ firstMerged: false, merged: false, vMerge: null, vAlign: null, noWrap: false, borders: {}, shd: null, width: null });

export function readTap(grpprls: Uint8Array[]): Tap {
  const tap: Tap = {
    centers: [], cells: [], gapHalf: 0, bidi: false, jc: null, height: 0, header: false, cantSplit: false,
    borders: {}, width: null, autofit: true, cellMargins: {}, indent: null,
  };
  const shades: Shading[] = [];
  let shadesNew = false;
  // sprmTJc90 is physical, sprmTJc logical; the logical one wins when both are present.
  let jc90: string | null = null;
  let jcLogical: string | null = null;
  for (const g of grpprls) {
    for (const { op, arg } of sprms(g)) {
      switch (op) {
        case 0xd608: defTable(tap, arg); break;
        case 0x9602: tap.gapHalf = arg.i16(0); break;
        case 0x9601: {
          const shift = arg.i16(0) - (tap.centers[0] ?? 0) - tap.gapHalf;
          tap.centers = tap.centers.map((c) => c + shift);
          break;
        }
        case 0x560b: case 0x5664: tap.bidi = arg.u16(0) === 1; break;
        case 0x5400: jc90 = ['left', 'center', 'right'][arg.u16(0)] ?? null; break;
        case 0x548a: jcLogical = ['left', 'center', 'right'][arg.u16(0)] ?? null; break;
        case 0x9407: tap.height = arg.i16(0); break;
        case 0x3404: tap.header = arg.u8(0) === 1; break;
        case 0x3403: case 0x3466: tap.cantSplit = arg.u8(0) === 1; break;
        case 0x3615: tap.autofit = arg.u8(0) === 1; break;
        case 0xf614: tap.width = { w: arg.i16(1), type: FTS[arg.u8(0)] ?? 'auto' }; break;
        case 0xd605: TABLE_SIDES.forEach((s, i) => (tap.borders[s] = brc80(arg, i * 4))); break;
        case 0xd613: TABLE_SIDES.forEach((s, i) => (tap.borders[s] = brc(arg, i * 8))); break;
        case 0xd609:
          if (!shadesNew) for (let i = 0; i * 2 < arg.length; i++) shades[i] = shd80(arg, i * 2) ?? NO_SHADE;
          break;
        case 0xd612:
          shadesNew = true;
          for (let i = 0; i * 10 < arg.length; i++) shades[i] = shd(arg, i * 10) ?? NO_SHADE;
          break;
        case 0xd62f: case 0xd620: setBorders(tap, arg, op === 0xd620); break;
        case 0xd62b: { const c = tap.cells[arg.u8(0)]; if (c) c.vMerge = vMergeOf(arg.u8(1)); break; }
        case 0xd62c: cellRange(tap, arg, (c) => (c.vAlign = V_ALIGN[arg.u8(2)] ?? null)); break;
        case 0xd635: cellRange(tap, arg, (c) => (c.width = { w: arg.i16(3), type: FTS[arg.u8(2)] ?? 'dxa' })); break;
        case 0x5624: for (let i = arg.u8(0); i < arg.u8(1) && i < tap.cells.length; i++) tap.cells[i][i === arg.u8(0) ? 'firstMerged' : 'merged'] = true; break;
        case 0x5625: for (let i = arg.u8(0); i < arg.u8(1) && i < tap.cells.length; i++) tap.cells[i].firstMerged = tap.cells[i].merged = false; break;
        case 0xd634: cellPadding(tap, arg); break;
        case 0xf661: tap.indent = arg.u8(0) === 3 ? arg.i16(1) : 0; break;
      }
    }
  }
  tap.jc = jcLogical ?? (tap.bidi && jc90 === 'right' ? 'left' : tap.bidi && jc90 === 'left' ? 'right' : jc90);
  shades.forEach((s, i) => {
    if (tap.cells[i] && s !== NO_SHADE) tap.cells[i].shd = s;
  });
  return tap;
}

const NO_SHADE: Shading = { val: 'clear', color: 'auto', fill: 'auto' };

const vMergeOf = (v: number): Tc['vMerge'] => (v === 3 ? 'restart' : v === 1 ? 'continue' : null);

function defTable(tap: Tap, arg: Bytes) {
  const n = arg.u8(0);
  tap.centers = [];
  for (let i = 0; i <= n; i++) tap.centers.push(arg.i16(1 + i * 2));
  tap.cells = [];
  const base = 1 + (n + 1) * 2;
  for (let i = 0; i < n; i++) {
    const tc = newTc();
    const o = base + i * 20;
    if (o + 20 <= arg.length) {
      const grf = arg.u16(o);
      tc.firstMerged = (grf & 3) === 1;
      tc.merged = (grf & 3) >= 2;
      tc.vMerge = vMergeOf((grf >> 5) & 3);
      tc.vAlign = V_ALIGN[(grf >> 7) & 3] ?? null;
      tc.noWrap = !!(grf & 0x2000);
      SIDES.forEach((s, j) => (tc.borders[s] = brc80(arg, o + 4 + j * 4)));
    }
    tap.cells.push(tc);
  }
}

/** sprmTSetBrc: a border for some sides of a range of cells. */
function setBorders(tap: Tap, arg: Bytes, old: boolean) {
  const sides = arg.u8(2);
  const border = old ? brc80(arg, 3) : brc(arg, 3);
  for (let i = arg.u8(0); i < arg.u8(1) && i < tap.cells.length; i++) {
    SIDES.forEach((s, j) => {
      if (sides & (1 << j)) tap.cells[i].borders[s] = border;
    });
  }
}

/** Operands that start with an itcFirst, itcLim pair. */
function cellRange(tap: Tap, arg: Bytes, set: (c: Tc) => void) {
  for (let i = arg.u8(0); i < arg.u8(1) && i < tap.cells.length; i++) set(tap.cells[i]);
}

/** sprmTCellPaddingDefault: itcFirst, itcLim, sides, units, width. */
function cellPadding(tap: Tap, arg: Bytes) {
  const sides = arg.u8(2);
  const w = arg.i16(4);
  SIDES.forEach((s, j) => {
    if (sides & (1 << j)) tap.cellMargins[s] = w;
  });
}
