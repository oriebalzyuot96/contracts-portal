import type { ByteSizeLabel } from '../../types/editor-port-byte-size.types';

const KB = 1024;
const MB = KB * 1024;

/** A file size as a number and the translation key of its unit. */
export function byteSizeLabel(bytes: number): ByteSizeLabel {
  if (bytes >= MB) {
    return { value: Math.round((bytes / MB) * 10) / 10, unitKey: 'PDF_EDITOR_SIZE_MB' };
  }
  if (bytes >= KB) return { value: Math.round(bytes / KB), unitKey: 'PDF_EDITOR_SIZE_KB' };
  return { value: bytes, unitKey: 'PDF_EDITOR_SIZE_BYTES' };
}

/** How much smaller `after` is than `before`, as a whole percentage (negative when it grew). */
export function savedPercent(before: number, after: number): number {
  return before > 0 ? Math.round((1 - after / before) * 100) : 0;
}

/** A file size as translated text, such as "8 KB". */
export function byteSizeText(
  bytes: number,
  translate: (key: string, params: { n: number }) => string
): string {
  const { value, unitKey } = byteSizeLabel(bytes);
  return translate(unitKey, { n: value });
}
