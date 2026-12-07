import { Bytes } from './bytes';
import { Fib, FcLcb } from './fib';

/** A style from the style sheet ([MS-DOC] 2.9.271 STSH). */
export interface DocStyle {
  istd: number;
  sti: number;
  /** 1 paragraph, 2 character, 3 table, 4 numbering. */
  kind: number;
  basedOn: number;
  next: number;
  name: string;
  papx: Uint8Array | null;
  chpx: Uint8Array | null;
}

export interface StyleSheet {
  styles: (DocStyle | null)[];
  /** Default fonts of the document: ascii, east Asian, other and complex script. */
  fonts: { ascii: number; ea: number; other: number; cs: number };
}

const NO_STYLE = 0xfff;

export function readStyleSheet(table: Bytes, fib: Fib): StyleSheet {
  const { fc, lcb } = fib.fcLcb(FcLcb.Stshf);
  const styles: (DocStyle | null)[] = [];
  if (lcb < 2) return { styles, fonts: { ascii: 0, ea: 0, other: 0, cs: 0 } };
  const cbStshi = table.u16(fc);
  const stshi = fc + 2;
  const cstd = table.u16(stshi);
  const cbBase = table.u16(stshi + 2);
  const fonts = { ascii: table.u16(stshi + 12), ea: table.u16(stshi + 14), other: table.u16(stshi + 16), cs: cbStshi >= 20 ? table.u16(stshi + 18) : 0 };
  let o = stshi + cbStshi;
  const end = fc + lcb;
  for (let istd = 0; istd < cstd && o + 2 <= end; istd++) {
    const cbStd = table.u16(o);
    const at = o + 2;
    o = at + cbStd;
    if (!cbStd) {
      styles.push(null);
      continue;
    }
    styles.push(readStd(table, at, cbStd, cbBase, istd));
  }
  return { styles, fonts };
}

function readStd(b: Bytes, at: number, size: number, cbBase: number, istd: number): DocStyle {
  const w0 = b.u16(at);
  const w1 = b.u16(at + 2);
  const w2 = b.u16(at + 4);
  const kind = w1 & 0xf;
  const cupx = w2 & 0xf;
  let o = at + cbBase;
  const cch = b.u16(o);
  const name = b.utf16(o + 2, cch);
  o += 2 + cch * 2 + 2;
  const upx: Uint8Array[] = [];
  const end = at + size;
  for (let i = 0; i < cupx && o + 2 <= end; i++) {
    const cb = b.u16(o);
    upx.push(b.slice(o + 2, cb));
    o += 2 + cb + (cb & 1);
  }
  // Paragraph styles carry PAPX then CHPX; character styles CHPX; table styles TAPX, PAPX, CHPX.
  let papx: Uint8Array | null = null;
  let chpx: Uint8Array | null = null;
  if (kind === 1) {
    papx = upx[0] ? upx[0].subarray(2) : null;
    chpx = upx[1] ?? null;
  } else if (kind === 2) chpx = upx[0] ?? null;
  else if (kind === 3) {
    papx = upx[1] ? upx[1].subarray(2) : null;
    chpx = upx[2] ?? null;
  } else if (kind === 4) papx = upx[0] ? upx[0].subarray(2) : null;
  const basedOn = w1 >> 4;
  const next = w2 >> 4;
  return { istd, sti: w0 & 0xfff, kind, basedOn: basedOn === NO_STYLE ? -1 : basedOn, next: next === NO_STYLE ? -1 : next, name, papx, chpx };
}

/** The defaults and headings keep their .docx identifiers whatever language their names are in. */
const BUILT_IN: Record<number, string> = {
  0: 'Normal', 1: 'Heading1', 2: 'Heading2', 3: 'Heading3', 4: 'Heading4', 5: 'Heading5', 6: 'Heading6', 7: 'Heading7',
  8: 'Heading8', 9: 'Heading9', 65: 'DefaultParagraphFont', 105: 'TableNormal', 107: 'NoList',
};

/** Style identifiers by istd: built-in names for built-in styles, the name without spaces otherwise. */
export function styleIds(sheet: StyleSheet): Map<number, string> {
  const ids = new Map<number, string>();
  const used = new Set<string>();
  sheet.styles.forEach((s, istd) => {
    if (!s) return;
    let id = BUILT_IN[s.sti] ?? (s.name.replace(/[^\p{L}\p{N}]/gu, '') || `Style${istd}`);
    if (used.has(id.toLowerCase())) id = `${id}${istd}`;
    used.add(id.toLowerCase());
    ids.set(istd, id);
  });
  return ids;
}
