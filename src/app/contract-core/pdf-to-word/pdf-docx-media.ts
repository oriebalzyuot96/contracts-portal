import type { DocxBackground } from './pdf-docx.types';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** A short key of a picture's type and bytes; pictures with different keys are never the same. */
export function mediaKey(picture: DocxBackground): string {
  let hash = FNV_OFFSET;
  for (const byte of picture.data) hash = Math.imul(hash ^ byte, FNV_PRIME);
  return `${picture.mime}:${picture.data.length}:${(hash >>> 0).toString(36)}`;
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Hands out one relationship per distinct picture: a logo or stamp drawn the same on every page is
 * stored in the .docx once and every page points at it.
 */
export class MediaRegistry {
  private readonly seen = new Map<string, { relId: string; data: Uint8Array }[]>();

  find(picture: DocxBackground): string | null {
    return this.seen.get(mediaKey(picture))?.find(entry => sameBytes(entry.data, picture.data))?.relId ?? null;
  }

  remember(picture: DocxBackground, relId: string): void {
    const key = mediaKey(picture);
    this.seen.set(key, [...(this.seen.get(key) ?? []), { relId, data: picture.data }]);
  }
}
