import type { PdfColor } from './graphics.types';
import type { Rect } from './page.types';
import type { QrErrorCorrection } from '../enums/barcode-qr-error-correction.enum';

export interface QrEncodeOptions {
  /** Medium when left out. */
  errorCorrection?: QrErrorCorrection;
  /** Smallest version to use, 1 to 40; the encoder still grows past it when the text needs more room. */
  minVersion?: number;
  /** Largest version allowed, 1 to 40; text that needs more raises {@link QrCapacityError}. */
  maxVersion?: number;
  /** Mask pattern 0 to 7; the one with the lowest penalty score when left out. */
  mask?: number;
}

/** An encoded symbol: `size` by `size` modules, without the quiet zone. */
export interface QrMatrix {
  readonly version: number;
  /** Modules per side, `17 + 4 * version`. */
  readonly size: number;
  readonly mask: number;
  readonly errorCorrection: QrErrorCorrection;
  /** Row by row from the top left, 1 for a dark module. */
  readonly modules: Uint8Array;
  /** False outside the symbol. */
  isDark(row: number, col: number): boolean;
}

/** How the codewords of one version and level are split into Reed-Solomon blocks. */
export interface QrBlockLayout {
  readonly totalCodewords: number;
  readonly dataCodewords: number;
  readonly blocks: number;
  readonly eccPerBlock: number;
  /** Blocks holding `shortDataLength` data codewords; the rest hold one more. */
  readonly shortBlocks: number;
  readonly shortDataLength: number;
}

export interface DrawQrCodeOptions extends QrEncodeOptions {
  /** Where the symbol goes; it is square, centred, and as large as the smaller side allows. */
  rect: Rect;
  /** Light margin around the symbol in modules, inside `rect`; 4 when left out. */
  quietZone?: number;
  /** Black when left out. */
  darkColor?: PdfColor;
  /** Fills the symbol and its quiet zone first; nothing is painted behind the modules when left out. */
  lightColor?: PdfColor;
}

/** A horizontal run of dark modules. */
export interface QrRun {
  readonly row: number;
  readonly col: number;
  readonly length: number;
}

/** Where a symbol lands on the page, in points. */
export interface QrPlacement {
  /** Left edge of the quiet zone. */
  readonly x: number;
  /** Top edge of the quiet zone (page y grows upwards). */
  readonly top: number;
  /** Side of one module. */
  readonly module: number;
  readonly quietZone: number;
  /** Modules per side including both quiet zones. */
  readonly span: number;
}
