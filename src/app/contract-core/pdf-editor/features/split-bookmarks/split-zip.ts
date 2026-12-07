import type JSZip from '../../../word/lib/jszip/jszip.min.js';
import type { ZipEntry } from '../../types/split-bookmarks.types';

/** The zip library the Word editor already ships, loaded on first use. */
function loadZip(): Promise<typeof JSZip> {
  return import('../../../word/lib/jszip/jszip.min.js').then(m => m.default);
}

/**
 * A ZIP archive of `entries`. PDF content is compressed already, so the files are stored rather
 * than deflated again: much faster on large documents for almost the same size. Names keep any
 * script; the archive marks them as UTF-8.
 */
export async function zipFiles(
  entries: readonly ZipEntry[],
  onProgress: (share: number) => void
): Promise<Uint8Array> {
  const Zip = await loadZip();
  const zip = new Zip();
  const date = new Date();
  for (const entry of entries) zip.file(entry.name, entry.bytes, { binary: true, date });
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' }, meta =>
    onProgress(Math.min(1, Math.max(0, meta.percent / 100)))
  );
}
