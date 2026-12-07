/** The BCH-protected format and version information words of a QR symbol. */
import { QrErrorCorrection } from '../enums/barcode-qr-error-correction.enum';

/** The two-bit level indicator of the format information. */
const LEVEL_BITS: Readonly<Record<QrErrorCorrection, number>> = {
  [QrErrorCorrection.Low]: 1,
  [QrErrorCorrection.Medium]: 0,
  [QrErrorCorrection.Quartile]: 3,
  [QrErrorCorrection.High]: 2,
};

const FORMAT_GENERATOR = 0x537;
const FORMAT_MASK = 0x5412;
const VERSION_GENERATOR = 0x1f25;

/** Remainder of `value * x^checkBits` divided by the generator polynomial. */
function bchRemainder(value: number, generator: number, checkBits: number): number {
  let remainder = value;
  for (let i = 0; i < checkBits; i++)
    remainder = (remainder << 1) ^ ((remainder >>> (checkBits - 1)) * generator);
  return remainder;
}

/** The 15-bit format information: level and mask, ten BCH(15,5) check bits, XORed with 0x5412. */
export function formatInfoBits(level: QrErrorCorrection, mask: number): number {
  const data = (LEVEL_BITS[level] << 3) | mask;
  return ((data << 10) | bchRemainder(data, FORMAT_GENERATOR, 10)) ^ FORMAT_MASK;
}

/** The 18-bit version information of versions 7 and up: the version and twelve BCH(18,6) check bits. */
export function versionInfoBits(version: number): number {
  return (version << 12) | bchRemainder(version, VERSION_GENERATOR, 12);
}
