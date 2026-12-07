import type { OcrByteCache } from './ocr-byte-cache.model';

/** Everything the store touches outside itself, so specs can supply fakes. */
export interface OcrModelEnvironment {
  readonly fetchBytes: (url: string) => Promise<Uint8Array>;
  readonly digest: (bytes: Uint8Array) => Promise<string>;
  readonly cache: OcrByteCache | null;
}
