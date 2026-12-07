import { Bytes } from './bytes';
import { Fib, FcLcb } from './fib';

/** Font names by index from SttbfFfn ([MS-DOC] 2.9.286, FFN 2.9.85). */
export function readFonts(table: Bytes, fib: Fib): string[] {
  const { fc, lcb } = fib.fcLcb(FcLcb.SttbfFfn);
  const names: string[] = [];
  if (lcb < 4) return names;
  const count = table.u16(fc);
  let o = fc + 4;
  const end = fc + lcb;
  for (let i = 0; i < count && o < end; i++) {
    const cb = table.u8(o);
    const ffn = o + 1;
    let name = '';
    for (let p = ffn + 39; p + 1 < ffn + cb; p += 2) {
      const c = table.u16(p);
      if (!c) break;
      name += String.fromCharCode(c);
    }
    names.push(name);
    o = ffn + cb;
  }
  return names;
}
