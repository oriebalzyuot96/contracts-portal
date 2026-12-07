import { detectFileKind } from 'src/app/shared/utils/upload-check.util';
import type { FieldPicture } from '../../models/download-field-picture.model';

const DATA_IMAGE = /^data:image\/[\w.+-]+((?:;[\w-]+=[^;,]*)*)(;base64)?,/i;
const BARE_BASE64 = /^[A-Za-z0-9+/\s]+=*$/;
const SVG_START = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i;
const HEAD_BYTES = 1024;

function fromBase64(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text.replace(/\s+/g, '')), char => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function classify(bytes: Uint8Array | null): FieldPicture | null {
  if (!bytes?.length) return null;
  const kind = detectFileKind(bytes.subarray(0, HEAD_BYTES));
  if (kind === 'png' || kind === 'jpeg') return { bytes, kind };
  if (kind === 'svg' || kind === 'webp' || kind === 'gif' || kind === 'bmp') {
    return { bytes, kind: 'other' };
  }
  return null;
}

/** Whether a field value is meant as a picture (without reading it): a data URL or SVG markup. */
export function looksLikePicture(value: string): boolean {
  const trimmed = value.trim();
  return DATA_IMAGE.test(trimmed) || SVG_START.test(trimmed);
}

/**
 * The picture a field value holds, as the shown field draws it: a data URL of any image type,
 * SVG markup (the value of an SVG signature), or bare base64 of a PNG or JPEG. Null for anything
 * else, such as a web address.
 */
export function fieldPictureOf(value: string): FieldPicture | null {
  const trimmed = value.trim();
  const dataUrl = DATA_IMAGE.exec(trimmed);
  if (dataUrl) {
    const payload = trimmed.slice(dataUrl[0].length);
    if (dataUrl[2]) return classify(fromBase64(payload));
    try {
      return classify(new TextEncoder().encode(decodeURIComponent(payload)));
    } catch {
      return null;
    }
  }
  if (SVG_START.test(trimmed)) return classify(new TextEncoder().encode(trimmed));
  if (trimmed.length > 16 && BARE_BASE64.test(trimmed)) {
    const picture = classify(fromBase64(trimmed));
    return picture && picture.kind !== 'other' ? picture : null;
  }
  return null;
}
