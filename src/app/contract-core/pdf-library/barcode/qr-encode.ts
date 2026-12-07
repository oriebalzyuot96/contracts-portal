/**
 * QR code symbols per ISO/IEC 18004 (model 2), versions 1 to 40, levels L, M, Q and H.
 *
 * The text is written as one byte-mode segment holding its UTF-8 bytes, with no ECI header:
 * readers that follow the standard to the letter assume ISO/IEC 8859-1 there, but phone and
 * library decoders detect UTF-8, and a header would stop some of them reading the symbol at all.
 */
import { QrErrorCorrection } from '../enums/barcode-qr-error-correction.enum';
import { QrCapacityError, QrOptionsError } from './errors';
import { QR_LIMITS } from '../constants/barcode.constants';
import { dataCodewords, interleaveBlocks } from './qr-codewords';
import { QrGrid } from './qr-matrix';
import { QR_MASK_COUNT } from '../constants/barcode-2.constants';
import { byteCapacity, isQrVersion } from './qr-tables';
import type { QrEncodeOptions, QrMatrix } from '../types/barcode-qr.types';

const LEVELS: readonly QrErrorCorrection[] = Object.values(QrErrorCorrection);

function versionOption(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!isQrVersion(value))
    throw new QrOptionsError(
      `${name} must be a whole number from ${QR_LIMITS.minVersion} to ${QR_LIMITS.maxVersion}`
    );
  return value;
}

/** The smallest version from `minVersion` up that holds the payload, or a {@link QrCapacityError}. */
export function pickVersion(
  payloadBytes: number,
  level: QrErrorCorrection,
  minVersion: number = QR_LIMITS.minVersion,
  maxVersion: number = QR_LIMITS.maxVersion
): number {
  for (let version = minVersion; version <= maxVersion; version++)
    if (payloadBytes <= byteCapacity(version, level)) return version;
  throw new QrCapacityError(
    `The text does not fit a QR code of level ${level} up to version ${maxVersion}`,
    payloadBytes,
    byteCapacity(maxVersion, level)
  );
}

/** Encodes the bytes as they are; {@link encodeQr} is this over the UTF-8 bytes of a text. */
export function encodeQrBytes(payload: Uint8Array, options: QrEncodeOptions = {}): QrMatrix {
  const level = options.errorCorrection ?? QrErrorCorrection.Medium;
  if (!LEVELS.includes(level)) throw new QrOptionsError('Unknown QR error correction level');
  const minVersion = versionOption(options.minVersion, QR_LIMITS.minVersion, 'minVersion');
  const maxVersion = versionOption(options.maxVersion, QR_LIMITS.maxVersion, 'maxVersion');
  if (minVersion > maxVersion)
    throw new QrOptionsError('minVersion must not be greater than maxVersion');
  const forced = options.mask;
  if (forced !== undefined && !(Number.isInteger(forced) && forced >= 0 && forced < QR_MASK_COUNT))
    throw new QrOptionsError('mask must be a whole number from 0 to 7');
  if (payload.length > QR_LIMITS.maxPayloadBytes)
    throw new QrCapacityError(
      'The text is longer than any QR code holds',
      payload.length,
      QR_LIMITS.maxPayloadBytes
    );

  const version = pickVersion(payload.length, level, minVersion, maxVersion);
  const grid = new QrGrid(version);
  grid.placeCodewords(interleaveBlocks(dataCodewords(payload, version, level), version, level));

  let mask = forced ?? 0;
  if (forced === undefined) {
    let best = Infinity;
    for (let candidate = 0; candidate < QR_MASK_COUNT; candidate++) {
      grid.applyMask(candidate);
      grid.writeFormat(level, candidate);
      const score = grid.penalty();
      if (score < best) {
        best = score;
        mask = candidate;
      }
      grid.applyMask(candidate);
    }
  }
  grid.applyMask(mask);
  grid.writeFormat(level, mask);

  const { size, modules } = grid;
  return {
    version,
    size,
    mask,
    errorCorrection: level,
    modules,
    isDark: (row, col) =>
      Number.isInteger(row) &&
      Number.isInteger(col) &&
      row >= 0 &&
      col >= 0 &&
      row < size &&
      col < size &&
      modules[row * size + col] === 1,
  };
}

/**
 * Encodes a text as a QR symbol: the smallest version that holds it at the requested level,
 * masked with the pattern that scores best unless one is forced.
 */
export function encodeQr(text: string, options: QrEncodeOptions = {}): QrMatrix {
  if (typeof text !== 'string') throw new QrOptionsError('QR text must be a string');
  if (text.length > QR_LIMITS.maxPayloadBytes)
    throw new QrCapacityError(
      'The text is longer than any QR code holds',
      text.length,
      QR_LIMITS.maxPayloadBytes
    );
  return encodeQrBytes(new TextEncoder().encode(text), options);
}
