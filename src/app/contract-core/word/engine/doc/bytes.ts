/** Keeps a leading U+FEFF as a character, so text lengths match character positions. */
const UTF16 = new TextDecoder('utf-16le', { ignoreBOM: true });

/** Little-endian reads over a stream of a Word 97-2003 file, safe at the end of the data. */
export class Bytes {
  private readonly view: DataView;

  constructor(readonly data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  get length(): number {
    return this.data.length;
  }

  u8(o: number): number {
    return o >= 0 && o < this.data.length ? this.data[o] : 0;
  }
  u16(o: number): number {
    return o >= 0 && o + 2 <= this.data.length ? this.view.getUint16(o, true) : 0;
  }
  i16(o: number): number {
    return o >= 0 && o + 2 <= this.data.length ? this.view.getInt16(o, true) : 0;
  }
  u32(o: number): number {
    return o >= 0 && o + 4 <= this.data.length ? this.view.getUint32(o, true) : 0;
  }
  i32(o: number): number {
    return o >= 0 && o + 4 <= this.data.length ? this.view.getInt32(o, true) : 0;
  }
  slice(o: number, n: number): Uint8Array {
    const start = Math.max(0, Math.min(o, this.data.length));
    return this.data.subarray(start, Math.min(this.data.length, start + Math.max(0, n)));
  }
  /** UTF-16LE text of `count` characters. */
  utf16(o: number, count: number): string {
    // One UTF-16 code unit per character, so even an unpaired surrogate keeps positions aligned.
    if (count > 64 && o >= 0 && o + count * 2 <= this.data.length) return UTF16.decode(this.slice(o, count * 2));
    let s = '';
    for (let i = 0; i < count; i++) s += String.fromCharCode(this.u16(o + i * 2));
    return s;
  }
}

/**
 * A PLC: n+1 character positions followed by n data elements of `cbData` bytes each
 * ([MS-DOC] 2.2.2). `cbData` 0 means positions only.
 */
export interface Plc {
  cps: number[];
  /** Offset of the i-th data element in the source bytes. */
  dataAt(i: number): number;
  count: number;
}

export function readPlc(b: Bytes, fc: number, lcb: number, cbData: number): Plc {
  if (lcb < 4) return { cps: [], dataAt: () => 0, count: 0 };
  const n = cbData ? Math.floor((lcb - 4) / (4 + cbData)) : lcb / 4 - 1;
  const cps: number[] = [];
  for (let i = 0; i <= n; i++) cps.push(b.i32(fc + i * 4));
  const base = fc + (n + 1) * 4;
  return { cps, dataAt: (i) => base + i * cbData, count: n };
}

/** A string table (STTB, [MS-DOC] 2.2.4): strings and their extra data offsets. */
export function readSttb(b: Bytes, fc: number, lcb: number): { strings: string[]; extra: number[] } {
  const strings: string[] = [];
  const extra: number[] = [];
  if (lcb < 4) return { strings, extra };
  let o = fc;
  const extended = b.u16(o) === 0xffff;
  if (extended) o += 2;
  const count = b.u16(o);
  const cbExtra = b.u16(o + 2);
  o += 4;
  for (let i = 0; i < count && o < fc + lcb; i++) {
    if (extended) {
      const cch = b.u16(o);
      strings.push(b.utf16(o + 2, cch));
      o += 2 + cch * 2;
    } else {
      const cch = b.u8(o);
      let s = '';
      for (let j = 0; j < cch; j++) s += String.fromCharCode(b.u8(o + 1 + j));
      strings.push(s);
      o += 1 + cch;
    }
    extra.push(o);
    o += cbExtra;
  }
  return { strings, extra };
}
