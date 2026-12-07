/** Byte-level helpers for assembling the small WebAssembly module of the SIMD kernel. */

export function leb(value: number): number[] {
  const out: number[] = [];
  let rest = value >>> 0;
  do {
    const byte = rest & 0x7f;
    rest >>>= 7;
    out.push(rest ? byte | 0x80 : byte);
  } while (rest);
  return out;
}

export function section(id: number, body: number[]): number[] {
  return [id, ...leb(body.length), ...body];
}

export function name(text: string): number[] {
  return [text.length, ...Array.from(text, char => char.charCodeAt(0))];
}

export const get = (local: number) => [0x20, local];
export const set = (local: number) => [0x21, local];
export const constant = (value: number) => [0x41, ...leb(value)];
export const simd = (op: number, ...rest: number[]) => [0xfd, ...leb(op), ...rest];
export const f32Load = (offset: number) => [0x2a, 0x02, ...leb(offset)];
export const f32Store = (offset: number) => [0x38, 0x02, ...leb(offset)];
export const lane = (index: number) => simd(31, index);

export const V_LOAD = simd(0, 0x02, 0x00);
export const V_ZERO = simd(12, ...new Array<number>(16).fill(0));
export const V_ADD = simd(228);
export const V_MUL = simd(230);
