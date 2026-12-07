import { InjectionToken } from '@angular/core';
import { scheduleAfter } from '../../../word/core/utils/schedule.util';
import type { FileSaver } from '../../types/image-tools.types';

/** iOS Safari reads a download only after the person confirms its prompt, so the URL outlives that. */
const REVOKE_AFTER_MS = 40_000;

/**
 * Hands the file at `url` to the browser as a download named `fileName`, and calls `release`
 * once the browser has had time to read it. A browser without the download attribute (iOS
 * Safari before 13) opens the file in a new tab instead, where it can be saved or shared.
 */
export function deliverUrl(
  url: string,
  fileName: string,
  release: () => void,
  doc: Document = document
): void {
  const anchor = doc.createElement('a');
  anchor.href = url;
  anchor.rel = 'noopener';
  const supportsDownload = 'download' in (anchor as object);
  if (supportsDownload) anchor.download = fileName;
  else anchor.target = '_blank';
  doc.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  scheduleAfter(release, REVOKE_AFTER_MS);
}

/** Downloads `bytes` as a file named `fileName`. */
export function deliverBlob(
  bytes: Uint8Array,
  fileName: string,
  mime: string,
  doc: Document = document
): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  deliverUrl(url, fileName, () => URL.revokeObjectURL(url), doc);
}

export const FILE_SAVER = new InjectionToken<FileSaver>('IMAGE_TOOLS_FILE_SAVER', {
  providedIn: 'root',
  factory: () => (bytes, fileName, mime) => deliverBlob(bytes, fileName, mime),
});
