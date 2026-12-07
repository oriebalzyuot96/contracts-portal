import { scheduleAfter } from './schedule.util';

/** Time the object URL stays valid, so the browser can start the download first. */
const REVOKE_AFTER_MS = 5000;

/** Hands a blob to the browser as a file download. */
export function downloadBlob(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  scheduleAfter(() => URL.revokeObjectURL(a.href), REVOKE_AFTER_MS);
}

/** The file name without its .docx or .docm extension. */
export function baseName(fileName: string): string {
  return fileName.replace(/\.doc[xm]$/i, '');
}
