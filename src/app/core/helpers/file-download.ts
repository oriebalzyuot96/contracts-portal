import { scheduleAfter } from '@contract-core/word/core/utils/schedule.util';
import {
  DEFAULT_DOWNLOAD_MIME_TYPE,
  DOWNLOAD_FALLBACK_NAME,
  DOWNLOAD_MIME_TYPES,
  DOWNLOAD_URL_LIFETIME_MS,
} from './file-download.constants';

// eslint-disable-next-line no-control-regex
const FILE_SYSTEM_REJECTS = /[\\/:*?"<>|\u0000-\u001f]/g;

/** The server only produces .xlsx workbooks, so callers asking for 'xls' get 'xlsx'. */
function normalizeExtension(extension: string): string {
  const lower = extension.toLowerCase();
  return lower === 'xls' ? 'xlsx' : lower;
}

export function downloadMimeType(extension: string): string {
  return DOWNLOAD_MIME_TYPES[normalizeExtension(extension)] ?? DEFAULT_DOWNLOAD_MIME_TYPE;
}

/** `name` with one `.extension`, even when the server already put it on the name. */
export function downloadFileName(name: string | null | undefined, extension: string): string {
  const suffix = `.${normalizeExtension(extension)}`;
  let base = (name ?? '').replace(FILE_SYSTEM_REJECTS, '').trim();
  for (const known of new Set([suffix, `.${extension.toLowerCase()}`])) {
    if (base.toLowerCase().endsWith(known)) {
      base = base.slice(0, -known.length).trim();
      break;
    }
  }
  return `${base || DOWNLOAD_FALLBACK_NAME}${suffix}`;
}

/** Saves `blob` as `fileName`; where the browser ignores `download`, opens the file instead. */
export function deliverBlob(blob: Blob, fileName: string, doc: Document = document): void {
  const url = URL.createObjectURL(blob);
  const anchor = doc.createElement('a');
  if ('download' in anchor) {
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    doc.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } else if (!doc.defaultView?.open(url, '_blank')) {
    doc.location.assign(url);
  }
  scheduleAfter(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
}
