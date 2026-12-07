import { WordDocumentSource } from '../models/embed.models';

/** A data: URL prefix of any type, as uploaders and file readers add it. */
const DATA_URL_PREFIX = /^data:[^,]*;base64,/i;
/** Bytes per String.fromCharCode call, under the engines' argument limits. */
const CHUNK = 0x8000;

/** True when there is nothing to open: no value, or an empty string. */
export function isEmptySource(src: WordDocumentSource | null | undefined): src is null | undefined | '' {
  return src == null || (typeof src === 'string' && !src.trim());
}

/** The bytes of a document given as base64 (with or without a data: URL prefix), bytes or a Blob. */
export async function sourceBytes(src: WordDocumentSource): Promise<Uint8Array> {
  if (src instanceof Uint8Array) return src;
  if (src instanceof ArrayBuffer) return new Uint8Array(src);
  if (src instanceof Blob) return new Uint8Array(await src.arrayBuffer());
  return base64Bytes(src);
}

/** Decodes base64, dropping a data: URL prefix and any whitespace or line breaks. Throws on bad input. */
export function base64Bytes(text: string): Uint8Array {
  const binary = atob(text.trim().replace(DATA_URL_PREFIX, '').replace(/\s+/g, ''));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Plain base64 of a Blob, without a data: URL prefix. */
export async function blobBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}
