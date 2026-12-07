/** Reed-Solomon error correction over GF(256) with the QR field polynomial x^8+x^4+x^3+x^2+1 (0x11D). */
const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);

for (let i = 0, value = 1; i < 255; i++) {
  EXP[i] = value;
  EXP[i + 255] = value;
  LOG[value] = i;
  value <<= 1;
  if (value & 0x100) value ^= 0x11d;
}

/** Product of two field elements. */
export function gfMultiply(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

const generators = new Map<number, Uint8Array>();

/**
 * Coefficients of (x - 2^0)(x - 2^1)...(x - 2^(degree-1)), highest power first and without the
 * leading 1.
 */
export function rsGenerator(degree: number): Uint8Array {
  if (!Number.isInteger(degree) || degree < 1 || degree > 255)
    throw new RangeError(`Reed-Solomon degree must be 1 to 255, not ${degree}`);
  const cached = generators.get(degree);
  if (cached) return cached;
  const poly = new Uint8Array(degree);
  poly[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      poly[j] = gfMultiply(poly[j], root);
      if (j + 1 < degree) poly[j] ^= poly[j + 1];
    }
    root = gfMultiply(root, 2);
  }
  generators.set(degree, poly);
  return poly;
}

/** The `eccLength` error correction codewords of a block of data codewords. */
export function rsEncode(data: Uint8Array, eccLength: number): Uint8Array {
  const generator = rsGenerator(eccLength);
  const remainder = new Uint8Array(eccLength);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.copyWithin(0, 1);
    remainder[eccLength - 1] = 0;
    for (let i = 0; i < eccLength; i++) remainder[i] ^= gfMultiply(generator[i], factor);
  }
  return remainder;
}
