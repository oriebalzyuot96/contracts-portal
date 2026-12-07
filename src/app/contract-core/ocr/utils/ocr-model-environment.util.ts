import { ocrError, WEIGHT_CACHE_NAME, WEIGHT_CACHE_ORIGIN } from '../constants/ocr-product.constants';
import type { OcrByteCache } from '../models/ocr-byte-cache.model';
import type { OcrModelEnvironment } from '../models/ocr-model-environment.model';

export function browserModelEnvironment(): OcrModelEnvironment {
  return {
    fetchBytes: async (url) => {
      const response = await fetch(url, { credentials: 'same-origin' });
      if (!response.ok) {
        throw new Error(ocrError(`could not read bundled weight ${url} (${response.status})`));
      }
      return new Uint8Array(await response.arrayBuffer());
    },
    digest: async (bytes) => {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
      return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    },
    cache: typeof caches === 'undefined' ? null : cacheStorageBytes(),
  };
}

function cacheStorageBytes(): OcrByteCache {
  const open = () => caches.open(WEIGHT_CACHE_NAME);
  const url = (key: string) => new Request(`${WEIGHT_CACHE_ORIGIN}${key}`);
  return {
    get: async (key) => {
      const hit = await (await open()).match(url(key));
      return hit ? new Uint8Array(await hit.arrayBuffer()) : null;
    },
    put: async (key, bytes) => (await open()).put(url(key), new Response(bytes as BufferSource)),
    remove: async (key) => {
      await (await open()).delete(url(key));
    },
  };
}
