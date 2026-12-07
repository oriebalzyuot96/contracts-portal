import type JSZip from '../lib/jszip/jszip.min.js';

/**
 * The zip library, loaded on first use: it is only needed to open, create or save a document,
 * so it stays out of the first download.
 */
export function loadZip(): Promise<typeof JSZip> {
  return import('../lib/jszip/jszip.min.js').then((m) => m.default);
}
