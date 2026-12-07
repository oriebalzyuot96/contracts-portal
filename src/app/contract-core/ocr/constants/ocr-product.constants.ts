/** Digital Contracts in-browser OCR — product identity and bundled weight paths. */

export const DIGITAL_CONTRACTS_OCR = 'Digital Contracts OCR';

/** Static weight bundle shipped with the app (`src/assets/ocr`). */
export const WEIGHT_BUNDLE_ASSET_PATH = 'assets/ocr';

/** Every bundled weight file uses this prefix (`dc-ocr-detector.bin`, …). */
export const WEIGHT_FILE_PREFIX = 'dc-ocr-';

export const WEIGHT_BIN_SUFFIX = '.bin';

/** Browser Cache Storage bucket for verified weight blobs (same-origin fetch only). */
export const WEIGHT_CACHE_NAME = 'dc-ocr-models-v2';

/** Synthetic Request origin for cache keys only; never used for HTTP. */
export const WEIGHT_CACHE_ORIGIN = 'https://digital-contracts-ocr.bundle.invalid/';

export function ocrError(detail: string): string {
  return `${DIGITAL_CONTRACTS_OCR}: ${detail}`;
}