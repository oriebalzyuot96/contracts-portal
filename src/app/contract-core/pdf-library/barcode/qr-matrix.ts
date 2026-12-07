/** The module grid of a QR symbol: function patterns, codeword placement, masking and its scoring. */
import type { QrErrorCorrection } from '../enums/barcode-qr-error-correction.enum';
import { formatInfoBits, versionInfoBits } from './qr-bch';
import { alignmentPositions, qrSize } from './qr-tables';
const MASKS: readonly ((row: number, col: number) => boolean)[] = [
  (row, col) => (row + col) % 2 === 0,
  row => row % 2 === 0,
  (_row, col) => col % 3 === 0,
  (row, col) => (row + col) % 3 === 0,
  (row, col) => (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0,
  (row, col) => ((row * col) % 2) + ((row * col) % 3) === 0,
  (row, col) => (((row * col) % 2) + ((row * col) % 3)) % 2 === 0,
  (row, col) => (((row + col) % 2) + ((row * col) % 3)) % 2 === 0,
];

/** Whether a mask pattern inverts the module at a position. */
export const maskInverts = (mask: number, row: number, col: number): boolean =>
  MASKS[mask](row, col);

/** A square grid under construction: module colours and which modules belong to function patterns. */
export class QrGrid {
  readonly size: number;
  /** Row by row, 1 for dark. */
  readonly modules: Uint8Array;
  /** Row by row, 1 for a module no data may occupy and no mask may touch. */
  readonly reserved: Uint8Array;

  constructor(readonly version: number) {
    this.size = qrSize(version);
    this.modules = new Uint8Array(this.size * this.size);
    this.reserved = new Uint8Array(this.size * this.size);
    this.#drawFunctionPatterns();
  }

  isDark(row: number, col: number): boolean {
    return (
      row >= 0 &&
      col >= 0 &&
      row < this.size &&
      col < this.size &&
      this.modules[row * this.size + col] === 1
    );
  }

  #setFunction(row: number, col: number, dark: boolean): void {
    if (row < 0 || col < 0 || row >= this.size || col >= this.size) return;
    const index = row * this.size + col;
    this.modules[index] = dark ? 1 : 0;
    this.reserved[index] = 1;
  }

  #drawFunctionPatterns(): void {
    const { size, version } = this;
    for (let i = 0; i < size; i++) {
      this.#setFunction(6, i, i % 2 === 0);
      this.#setFunction(i, 6, i % 2 === 0);
    }
    this.#drawFinder(3, 3);
    this.#drawFinder(3, size - 4);
    this.#drawFinder(size - 4, 3);
    const centres = alignmentPositions(version);
    const last = centres.length - 1;
    centres.forEach((row, i) =>
      centres.forEach((col, j) => {
        const onFinder = (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
        if (!onFinder) this.#drawAlignment(row, col);
      })
    );
    this.#drawFormat(0);
    this.#setFunction(size - 8, 8, true);
    if (version >= 7) this.#drawVersion();
  }

  /** A 7x7 finder pattern and its light separator, clipped at the symbol edge. */
  #drawFinder(centreRow: number, centreCol: number): void {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        this.#setFunction(centreRow + dy, centreCol + dx, ring !== 2 && ring !== 4);
      }
  }

  #drawAlignment(centreRow: number, centreCol: number): void {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++)
        this.#setFunction(
          centreRow + dy,
          centreCol + dx,
          Math.max(Math.abs(dx), Math.abs(dy)) !== 1
        );
  }

  /** Both copies of the 15 format bits: around the top-left finder, and split along the other two. */
  #drawFormat(bits: number): void {
    const { size } = this;
    const bit = (i: number): boolean => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) this.#setFunction(i, 8, bit(i));
    this.#setFunction(7, 8, bit(6));
    this.#setFunction(8, 8, bit(7));
    this.#setFunction(8, 7, bit(8));
    for (let i = 9; i < 15; i++) this.#setFunction(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) this.#setFunction(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) this.#setFunction(size - 15 + i, 8, bit(i));
  }

  /** Both 6x3 copies of the 18 version bits, beside the top-right and bottom-left finders. */
  #drawVersion(): void {
    const bits = versionInfoBits(this.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.#setFunction(b, a, dark);
      this.#setFunction(a, b, dark);
    }
  }

  /**
   * Places the codeword bits, most significant first, in the two-module-wide columns that snake
   * up and down from the bottom right, skipping function modules and the vertical timing column.
   * Modules past the last codeword (the remainder bits) stay light.
   */
  placeCodewords(codewords: Uint8Array): void {
    const { size } = this;
    const bitCount = codewords.length * 8;
    let index = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let step = 0; step < size; step++) {
        const row = upward ? size - 1 - step : step;
        for (let j = 0; j < 2; j++) {
          const at = row * size + right - j;
          if (this.reserved[at] || index >= bitCount) continue;
          this.modules[at] = (codewords[index >>> 3] >>> (7 - (index & 7))) & 1;
          index++;
        }
      }
    }
  }

  /** Inverts the data modules a mask selects; applying the same mask again undoes it. */
  applyMask(mask: number): void {
    const { size } = this;
    const inverts = MASKS[mask];
    for (let row = 0; row < size; row++)
      for (let col = 0; col < size; col++) {
        const at = row * size + col;
        if (!this.reserved[at] && inverts(row, col)) this.modules[at] ^= 1;
      }
  }

  writeFormat(level: QrErrorCorrection, mask: number): void {
    this.#drawFormat(formatInfoBits(level, mask));
  }

  /** The mask evaluation score of the grid as it stands (lower is better). */
  penalty(): number {
    return qrPenalty(this.modules, this.size);
  }
}

const RUN_PENALTY = 3;
const BLOCK_PENALTY = 3;
const FINDER_PENALTY = 40;
const BALANCE_PENALTY = 10;

/** Rules 1 and 3 along one line of modules, read through `at`. */
function linePenalty(size: number, at: (i: number) => number): number {
  let score = 0;
  let run = 0;
  let history = 0;
  for (let i = 0; i < size; i++) {
    const colour = at(i);
    run = i > 0 && colour === at(i - 1) ? run + 1 : 1;
    if (run === 5) score += RUN_PENALTY;
    else if (run > 5) score++;
    history = ((history << 1) | colour) & 0x7ff;
    if (i >= 10 && (history === 0b10111010000 || history === 0b00001011101))
      score += FINDER_PENALTY;
  }
  return score;
}

/**
 * The four-rule mask score: runs of five or more in a line, 2x2 blocks of one colour, the
 * finder-like 1:1:3:1:1 pattern with four light modules beside it, and distance from half dark.
 */
export function qrPenalty(modules: Uint8Array, size: number): number {
  let score = 0;
  let dark = 0;
  for (let i = 0; i < size; i++) {
    score += linePenalty(size, j => modules[i * size + j]);
    score += linePenalty(size, j => modules[j * size + i]);
  }
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const at = row * size + col;
      const colour = modules[at];
      dark += colour;
      if (
        row + 1 < size &&
        col + 1 < size &&
        colour === modules[at + 1] &&
        colour === modules[at + size] &&
        colour === modules[at + size + 1]
      )
        score += BLOCK_PENALTY;
    }
  const total = size * size;
  const steps = Math.floor((Math.abs(dark * 2 - total) * 10) / total);
  return score + steps * BALANCE_PENALTY;
}
