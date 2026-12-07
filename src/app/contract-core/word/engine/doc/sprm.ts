import { Bytes } from './bytes';

/** One property modifier ([MS-DOC] 2.2.5.1): its 16-bit code and operand. */
export interface Sprm {
  op: number;
  /** The operand bytes (for variable-size operands, without the size prefix). */
  arg: Bytes;
}

const SIZE_BY_SPRA = [1, 1, 2, 4, 2, 2, -1, 3];
const SPRM_T_DEF_TABLE = 0xd608;
const SPRM_P_CHG_TABS = 0xc615;

/** The property group of a sprm: 1 paragraph, 2 character, 3 picture, 4 section, 5 table. */
export const sgcOf = (op: number) => (op >> 10) & 7;

/** Splits a grpprl into its sprms, stopping at a truncated one. */
export function sprms(grpprl: Uint8Array | null): Sprm[] {
  const out: Sprm[] = [];
  if (!grpprl) return out;
  const b = new Bytes(grpprl);
  let o = 0;
  while (o + 2 <= grpprl.length) {
    const op = b.u16(o);
    o += 2;
    let size = SIZE_BY_SPRA[op >> 13];
    let start = o;
    if (size < 0) {
      if (op === SPRM_T_DEF_TABLE) {
        size = b.u16(o) - 1;
        start = o + 2;
      } else if (op === SPRM_P_CHG_TABS && b.u8(o) === 255) {
        // The long form: a deletion list with close distances, then an addition list.
        const del = b.u8(o + 1);
        const add = b.u8(o + 2 + del * 4);
        size = 2 + del * 4 + add * 3;
        start = o + 1;
      } else {
        size = b.u8(o);
        start = o + 1;
      }
    }
    if (start + size > grpprl.length) break;
    out.push({ op, arg: new Bytes(grpprl.subarray(start, start + size)) });
    o = start + size;
  }
  return out;
}

/** A Word date and time (DTTM, [MS-DOC] 2.9.66) as an ISO string, or null when unset. */
export function dttm(v: number): string | null {
  if (!v) return null;
  const minute = v & 0x3f;
  const hour = (v >> 6) & 0x1f;
  const day = (v >> 11) & 0x1f;
  const month = (v >> 16) & 0xf;
  const year = ((v >> 20) & 0x1ff) + 1900;
  if (!day || !month) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${year}-${p(month)}-${p(day)}T${p(hour)}:${p(minute)}:00Z`;
}
