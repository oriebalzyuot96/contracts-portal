/** Big-endian bit packing for the hint tables of a linearized file (ISO 32000-1 F.4). */
import { PdfParseError } from '../errors';

/** Bits needed to write every value from 0 to `max` (0 when `max` is 0). */
export function bitsNeeded(max: number): number {
  let bits = 0;
  while (bits < 53 && 2 ** bits <= max) bits++;
  return bits;
}

export class BitWriter {
  readonly #bytes: number[] = [];
  #current = 0;
  #used = 0;

  /** Writes the low `bits` bits of a non-negative integer, most significant first. */
  write(value: number, bits: number): void {
    if (!Number.isInteger(value) || value < 0 || (bits < 53 && value >= 2 ** bits))
      throw new RangeError(`${value} does not fit in ${bits} bits`);
    for (let bit = bits - 1; bit >= 0; bit--) {
      this.#current = (this.#current << 1) | (Math.floor(value / 2 ** bit) % 2);
      if (++this.#used === 8) {
        this.#bytes.push(this.#current);
        this.#current = 0;
        this.#used = 0;
      }
    }
  }

  /** Pads with zero bits to the next byte boundary. */
  align(): void {
    if (this.#used) this.write(0, 8 - this.#used);
  }

  /** Whole bytes written so far (call `align` first to count a partial byte). */
  get length(): number {
    return this.#bytes.length;
  }

  result(): Uint8Array {
    this.align();
    return Uint8Array.from(this.#bytes);
  }
}

export class BitReader {
  #byte: number;
  #bit = 0;

  constructor(
    readonly bytes: Uint8Array,
    start = 0
  ) {
    this.#byte = start;
  }

  read(bits: number): number {
    let value = 0;
    for (let i = 0; i < bits; i++) {
      if (this.#byte >= this.bytes.length)
        throw new PdfParseError('The hint table ends early', this.#byte);
      const bit = (this.bytes[this.#byte] >> (7 - this.#bit)) & 1;
      value = value * 2 + bit;
      if (++this.#bit === 8) {
        this.#bit = 0;
        this.#byte++;
      }
    }
    return value;
  }

  /** Skips to the next byte boundary. */
  align(): void {
    if (this.#bit) {
      this.#bit = 0;
      this.#byte++;
    }
  }
}
