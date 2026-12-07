/** iOS Safari reads a download only after the person confirms its prompt, so the URL outlives that. */
export const DOWNLOAD_URL_LIFETIME_MS = 40_000;

export const DOWNLOAD_FALLBACK_NAME = 'document';

export const DOWNLOAD_MIME_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export const DEFAULT_DOWNLOAD_MIME_TYPE = 'application/octet-stream';
