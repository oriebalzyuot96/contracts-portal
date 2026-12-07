import { InjectionToken } from '@angular/core';
import { scheduleAfter } from '../../../word/core/utils/schedule.util';
import type { ZipSaver } from '../../types/split-bookmarks.types';

/** iOS Safari reads a download only after the person confirms its prompt, so the URL outlives that. */
const REVOKE_AFTER_MS = 40_000;

/** Downloads `bytes` as a ZIP archive named `fileName`. */
export function deliverZip(bytes: Uint8Array, fileName: string, doc: Document = document): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const anchor = doc.createElement('a');
  anchor.href = url;
  anchor.download = fileName.toLowerCase().endsWith('.zip') ? fileName : `${fileName}.zip`;
  anchor.rel = 'noopener';
  doc.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  scheduleAfter(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

export const SPLIT_ZIP_SAVER = new InjectionToken<ZipSaver>('SPLIT_ZIP_SAVER', {
  providedIn: 'root',
  factory: () => (bytes, fileName) => deliverZip(bytes, fileName),
});
