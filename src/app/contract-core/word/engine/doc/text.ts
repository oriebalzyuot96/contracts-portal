import { Bytes } from './bytes';
import { Fib, FcLcb } from './fib';

/** One piece of the piece table ([MS-DOC] 2.9.177): where a run of characters is stored. */
export interface Piece {
  cpStart: number;
  cpEnd: number;
  fc: number;
  compressed: boolean;
  /** Property modifier: a grpprl from the CLX when the piece carries one. */
  grpprl: Uint8Array | null;
}

/** Formatting runs found in the FKPs: byte ranges of the WordDocument stream with their property bytes. */
export interface FcRuns {
  starts: number[];
  ends: number[];
  props: (Uint8Array | null)[];
}

/** The code page of 8-bit text, chosen by the document's language id. */
export function codePageOf(lid: number): string {
  const primary = lid & 0x3ff;
  const pages: Record<number, string> = {
    0x01: 'windows-1256', 0x29: 'windows-1256', 0x20: 'windows-1256',
    0x0d: 'windows-1255', 0x08: 'windows-1253', 0x1f: 'windows-1254',
    0x19: 'windows-1251', 0x22: 'windows-1251', 0x23: 'windows-1251', 0x02: 'windows-1251',
    0x05: 'windows-1250', 0x15: 'windows-1250', 0x0e: 'windows-1250', 0x1a: 'windows-1250',
    0x18: 'windows-1250', 0x1b: 'windows-1250', 0x24: 'windows-1250',
    0x25: 'windows-1257', 0x26: 'windows-1257', 0x27: 'windows-1257', 0x2a: 'windows-1258', 0x1e: 'windows-874',
  };
  return pages[primary] ?? 'windows-1252';
}

/** The document text: pieces, characters by position and the byte position of each character. */
export class DocText {
  readonly pieces: Piece[] = [];
  private readonly decoder: TextDecoder;
  private text = '';

  constructor(
    private readonly word: Bytes,
    table: Bytes,
    fib: Fib,
  ) {
    this.decoder = new TextDecoder(codePageOf(fib.lid));
    const { fc, lcb } = fib.fcLcb(FcLcb.Clx);
    const prcs: Uint8Array[] = [];
    let o = fc;
    const end = fc + lcb;
    while (o < end && table.u8(o) === 0x01) {
      const cb = table.i16(o + 1);
      prcs.push(table.slice(o + 3, cb));
      o += 3 + Math.max(0, cb);
    }
    if (table.u8(o) === 0x02) {
      const size = table.u32(o + 1);
      const at = o + 5;
      const n = Math.floor((size - 4) / 12);
      for (let i = 0; i < n; i++) {
        const cpStart = table.i32(at + i * 4);
        const cpEnd = table.i32(at + (i + 1) * 4);
        const pcd = at + (n + 1) * 4 + i * 8;
        const raw = table.u32(pcd + 2);
        const compressed = !!(raw & 0x40000000);
        const prm = table.u16(pcd + 6);
        // Prm1 points at a grpprl in the CLX; the single-sprm Prm0 form is not applied.
        const grpprl = prm & 1 ? prcs[prm >> 1] ?? null : null;
        this.pieces.push({ cpStart, cpEnd, fc: compressed ? (raw & 0x3fffffff) / 2 : raw & 0x3fffffff, compressed, grpprl });
      }
    }
    if (!this.pieces.length) {
      // No piece table: Word 97 files always have one, so this is a damaged file; read it as one piece.
      const last = fib.ccpText + fib.ccpFtn + fib.ccpHdd + fib.ccpAtn + fib.ccpEdn + fib.ccpTxbx + fib.ccpHdrTxbx + 1;
      this.pieces.push({ cpStart: 0, cpEnd: last, fc: 0x800, compressed: true, grpprl: null });
    }
    this.text = this.pieces.map((p) => this.pieceText(p)).join('');
  }

  private pieceText(p: Piece): string {
    const count = Math.max(0, p.cpEnd - p.cpStart);
    if (p.compressed) return this.decoder.decode(this.word.slice(p.fc, count)).padEnd(count, '\0').slice(0, count);
    return this.word.utf16(p.fc, count);
  }

  get length(): number {
    return this.text.length;
  }

  /** Characters [start, end). */
  slice(start: number, end: number): string {
    return this.text.slice(start, end);
  }

  charAt(cp: number): string {
    return this.text[cp] ?? '';
  }

  pieceAt(cp: number): Piece | null {
    let lo = 0;
    let hi = this.pieces.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const p = this.pieces[mid];
      if (cp < p.cpStart) hi = mid - 1;
      else if (cp >= p.cpEnd) lo = mid + 1;
      else return p;
    }
    return null;
  }

  /** Byte position of a character in the WordDocument stream. */
  fcOf(cp: number): number {
    const p = this.pieceAt(cp);
    if (!p) return -1;
    return p.fc + (cp - p.cpStart) * (p.compressed ? 1 : 2);
  }

  /**
   * Splits [start, end) where the character formatting or the piece changes; each part carries
   * the CHPX bytes that apply and the piece's property modifier.
   */
  runs(start: number, end: number, chpx: FcRuns): { start: number; end: number; chpx: Uint8Array | null; prm: Uint8Array | null }[] {
    const out: { start: number; end: number; chpx: Uint8Array | null; prm: Uint8Array | null }[] = [];
    let cp = start;
    while (cp < end) {
      const p = this.pieceAt(cp);
      if (!p) {
        out.push({ start: cp, end, chpx: null, prm: null });
        break;
      }
      const size = p.compressed ? 1 : 2;
      const fc = p.fc + (cp - p.cpStart) * size;
      const i = findRun(chpx, fc);
      let stop = Math.min(end, p.cpEnd);
      if (i >= 0) stop = Math.min(stop, p.cpStart + Math.ceil((chpx.ends[i] - p.fc) / size));
      if (stop <= cp) stop = cp + 1;
      out.push({ start: cp, end: stop, chpx: i >= 0 ? chpx.props[i] : null, prm: p.grpprl });
      cp = stop;
    }
    return out;
  }
}

/** Index of the run containing byte position fc, or -1. */
export function findRun(runs: FcRuns, fc: number): number {
  let lo = 0;
  let hi = runs.starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fc < runs.starts[mid]) hi = mid - 1;
    else if (fc >= runs.ends[mid]) lo = mid + 1;
    else return mid;
  }
  return -1;
}

const FKP = 512;

/** Reads every CHPX FKP named by PlcBteChpx ([MS-DOC] 2.9.44). */
export function readChpxRuns(word: Bytes, table: Bytes, fib: Fib): FcRuns {
  const runs: FcRuns = { starts: [], ends: [], props: [] };
  for (const pn of binPages(table, fib, FcLcb.PlcfBteChpx)) {
    const base = pn * FKP;
    const crun = word.u8(base + FKP - 1);
    for (let i = 0; i < crun; i++) {
      const off = word.u8(base + (crun + 1) * 4 + i) * 2;
      runs.starts.push(word.u32(base + i * 4));
      runs.ends.push(word.u32(base + (i + 1) * 4));
      runs.props.push(off ? word.slice(base + off + 1, word.u8(base + off)) : null);
    }
  }
  return sortRuns(runs);
}

/** Reads every PAPX FKP named by PlcBtePapx ([MS-DOC] 2.9.175); each entry is istd + grpprl. */
export function readPapxRuns(word: Bytes, table: Bytes, fib: Fib): FcRuns {
  const runs: FcRuns = { starts: [], ends: [], props: [] };
  for (const pn of binPages(table, fib, FcLcb.PlcfBtePapx)) {
    const base = pn * FKP;
    const cpara = word.u8(base + FKP - 1);
    for (let i = 0; i < cpara; i++) {
      const off = word.u8(base + (cpara + 1) * 4 + i * 13) * 2;
      let bytes: Uint8Array | null = null;
      if (off) {
        const cb = word.u8(base + off);
        bytes = cb ? word.slice(base + off + 1, cb * 2 - 1) : word.slice(base + off + 2, word.u8(base + off + 1) * 2);
      }
      runs.starts.push(word.u32(base + i * 4));
      runs.ends.push(word.u32(base + (i + 1) * 4));
      runs.props.push(bytes);
    }
  }
  return sortRuns(runs);
}

function binPages(table: Bytes, fib: Fib, which: FcLcb): number[] {
  const { fc, lcb } = fib.fcLcb(which);
  if (lcb < 8) return [];
  const n = (lcb - 4) / 8;
  const pages: number[] = [];
  for (let i = 0; i < n; i++) pages.push(table.u32(fc + (n + 1) * 4 + i * 4) & 0x3fffff);
  return pages;
}

function sortRuns(runs: FcRuns): FcRuns {
  const order = runs.starts.map((_, i) => i).sort((a, b) => runs.starts[a] - runs.starts[b]);
  return { starts: order.map((i) => runs.starts[i]), ends: order.map((i) => runs.ends[i]), props: order.map((i) => runs.props[i]) };
}
