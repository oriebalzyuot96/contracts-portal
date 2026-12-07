import { Bytes } from './bytes';

/** Indexes into FibRgFcLcb97 ([MS-DOC] 2.5.6): each names an (fc, lcb) pair in the table stream. */
export enum FcLcb {
  StshfOrig = 0,
  Stshf = 1,
  PlcffndRef = 2,
  PlcffndTxt = 3,
  PlcfandRef = 4,
  PlcfandTxt = 5,
  PlcfSed = 6,
  PlcfHdd = 11,
  PlcfBteChpx = 12,
  PlcfBtePapx = 13,
  SttbfFfn = 15,
  PlcfFldMom = 16,
  PlcfFldHdr = 17,
  PlcfFldFtn = 18,
  PlcfFldAtn = 19,
  SttbfBkmk = 21,
  PlcfBkf = 22,
  PlcfBkl = 23,
  Dop = 31,
  Clx = 33,
  GrpXstAtnOwners = 36,
  SttbfAtnBkmk = 37,
  PlcSpaMom = 40,
  PlcSpaHdr = 41,
  PlcfAtnBkf = 42,
  PlcfAtnBkl = 43,
  PlcfendRef = 46,
  PlcfendTxt = 47,
  PlcfFldEdn = 48,
  DggInfo = 50,
  SttbfRMark = 51,
  PlcftxbxTxt = 56,
  PlcfHdrtxbxTxt = 58,
  PlfLst = 73,
  PlfLfo = 74,
  /** One ATRDPost10 (with the comment's date) per comment, from FibRgFcLcb2002. */
  AtrdExtra = 112,
}

export interface Fib {
  nFib: number;
  lid: number;
  complex: boolean;
  encrypted: boolean;
  obfuscated: boolean;
  /** "1Table" or "0Table". */
  tableName: string;
  ccpText: number;
  ccpFtn: number;
  ccpHdd: number;
  ccpAtn: number;
  ccpEdn: number;
  ccpTxbx: number;
  ccpHdrTxbx: number;
  fcLcb(index: FcLcb): { fc: number; lcb: number };
}

const W_IDENT = 0xa5ec;

/** Reads the File Information Block at the start of the WordDocument stream. */
export function readFib(b: Bytes): Fib | null {
  if (b.u16(0) !== W_IDENT) return null;
  const flags = b.u16(0x0a);
  const csw = b.u16(0x20);
  const lwBase = 0x22 + csw * 2;
  const cslw = b.u16(lwBase);
  const lw = (i: number) => b.i32(lwBase + 2 + i * 4);
  const fcBase = lwBase + 2 + cslw * 4;
  const cbRgFcLcb = b.u16(fcBase);
  // The base nFib tells Word 97 and later (0xC1) from Word 6 and 95; FibRgCswNew may name a newer one.
  return {
    nFib: b.u16(0x02),
    lid: b.u16(0x06),
    complex: !!(flags & 0x0004),
    encrypted: !!(flags & 0x0100),
    obfuscated: !!(flags & 0x8000),
    tableName: flags & 0x0200 ? '1Table' : '0Table',
    ccpText: lw(3),
    ccpFtn: lw(4),
    ccpHdd: lw(5),
    ccpAtn: lw(7),
    ccpEdn: lw(8),
    ccpTxbx: lw(9),
    ccpHdrTxbx: lw(10),
    fcLcb(index: FcLcb) {
      if (index >= cbRgFcLcb) return { fc: 0, lcb: 0 };
      const at = fcBase + 2 + index * 8;
      return { fc: b.u32(at), lcb: b.u32(at + 4) };
    },
  };
}
