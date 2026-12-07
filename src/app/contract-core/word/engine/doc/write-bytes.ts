/** Byte building for the Word 97-2003 writer: little-endian numbers, UTF-16 text, and property modifiers (sprms). */

export class ByteSink {
  private readonly bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }

  u8(v: number): this {
    this.bytes.push(v & 0xff);
    return this;
  }

  u16(v: number): this {
    return this.u8(v).u8(v >> 8);
  }

  u32(v: number): this {
    return this.u16(v).u16(v >>> 16);
  }

  raw(data: ArrayLike<number>): this {
    for (let i = 0; i < data.length; i++) this.bytes.push(data[i] & 0xff);
    return this;
  }

  utf16(text: string): this {
    for (let i = 0; i < text.length; i++) this.u16(text.charCodeAt(i));
    return this;
  }

  /** Pads with zeros to a multiple of `size`. */
  align(size: number): this {
    while (this.bytes.length % size) this.bytes.push(0);
    return this;
  }

  /** Writes a 16-bit number at an earlier position. */
  patch16(at: number, v: number): void {
    this.bytes[at] = v & 0xff;
    this.bytes[at + 1] = (v >> 8) & 0xff;
  }

  patch32(at: number, v: number): void {
    this.patch16(at, v);
    this.patch16(at + 2, v >>> 16);
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** Sprm codes the writer uses ([MS-DOC] 2.6). The top three bits give the operand size. */
export enum Sprm {
  PIstd = 0x4600,
  PBrcTop = 0xc64e,
  PBrcLeft = 0xc64f,
  PBrcBottom = 0xc650,
  PBrcRight = 0xc651,
  PBrcBetween = 0xc652,
  PChgTabs = 0xc60d,
  PHuge = 0x6646,
  SBkc = 0x3009,
  PKeepLines = 0x2405,
  PKeepNext = 0x2406,
  PIlvl = 0x260a,
  PIlfo = 0x460b,
  PIndFirst = 0x8460,
  PBefore = 0xa413,
  PAfter = 0xa414,
  PLine = 0x6412,
  CIstd = 0x4a30,
  CRevDel = 0x0800,
  CRevIns = 0x0801,
  CInsAuthor = 0x4804,
  CInsDate = 0x6805,
  CDelAuthor = 0x4863,
  CDelDate = 0x6864,
  PJc = 0x2461,
  PPageBreakBefore = 0x2407,
  PInTable = 0x2416,
  PTtp = 0x2417,
  PIndLeft = 0x845e,
  PIndRight = 0x845d,
  PBiDi = 0x2441,
  POutlineLvl = 0x2640,
  CBold = 0x0835,
  CItalic = 0x0836,
  CStrike = 0x0837,
  CBoldBi = 0x085c,
  CItalicBi = 0x085d,
  CUnderline = 0x2a3e,
  CColor = 0x6870,
  CShade = 0xca71,
  CSize = 0x4a43,
  CSizeCs = 0x4a61,
  CFontAscii = 0x4a4f,
  CFontHAnsi = 0x4a51,
  CFontCs = 0x4a5e,
  CVertAlign = 0x2a48,
  CBiDi = 0x085a,
  CComplex = 0x0882,
  CSpecial = 0x0855,
  CPicLocation = 0x6a03,
  TDefTable = 0xd608,
  THeader = 0x3404,
  TBiDi90 = 0x560b,
  TBiDi = 0x5664,
  SPageWidth = 0xb01f,
  SPageHeight = 0xb020,
  SOrientation = 0x301d,
  SLeft = 0xb021,
  SRight = 0xb022,
  STop = 0x9023,
  SBottom = 0x9024,
  SHeader = 0xb017,
  SFooter = 0xb018,
}

/** Property modifiers of one group, written in the order given. */
export class SprmList {
  private readonly out = new ByteSink();

  byte(op: Sprm, v: number): this {
    this.out.u16(op).u8(v);
    return this;
  }

  word(op: Sprm, v: number): this {
    this.out.u16(op).u16(v);
    return this;
  }

  dword(op: Sprm, v: number): this {
    this.out.u16(op).u32(v);
    return this;
  }

  /** A sprm with a one-byte size in front of its operand. */
  sized(op: Sprm, data: ArrayLike<number>): this {
    this.out.u16(op).u8(data.length).raw(data);
    return this;
  }

  /** sprmTDefTable: a two-byte size (operand length + 1) in front of its operand. */
  table(op: Sprm, data: ArrayLike<number>): this {
    this.out.u16(op).u16(data.length + 1).raw(data);
    return this;
  }

  get empty(): boolean {
    return this.out.length === 0;
  }

  toBytes(): Uint8Array {
    return this.out.toBytes();
  }
}

/** A COLORREF from #RRGGBB: red, green, blue and a zero byte (not automatic). */
export function colorRef(hex: string): number[] {
  const v = hex.replace('#', '');
  return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) || 0).concat(0);
}
