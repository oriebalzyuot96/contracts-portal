import { displayValue, SignatureField } from '../../engine/fields';

/** Ink and font used when a typed value is burned into the document as a picture. */
const FIELD_INK = '#111827';
const FIELD_FONT = 'Arial, sans-serif';
const SCALE = 4;

/** Renders a filled value to an image at the field's size, so any script is kept exactly. */
export async function fieldPng(f: SignatureField): Promise<string> {
  if (typeof f.value === 'string' && f.value.startsWith('data:image/')) return f.value;
  const c = document.createElement('canvas');
  c.width = Math.ceil(f.width * SCALE);
  c.height = Math.ceil(f.height * SCALE);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = f.formatting?.color ?? FIELD_INK;
  ctx.font = `${f.formatting?.bold ? 'bold ' : ''}${f.fontSize * SCALE * 1.33}px ${FIELD_FONT}`;
  ctx.textBaseline = 'middle';
  const text = displayValue(f);
  const rtl = /[֐-ࣿ]/.test(text);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillText(text, rtl ? c.width - 8 : 8, c.height / 2, c.width - 16);
  return c.toDataURL('image/png');
}

/** Decodes a base64 data: URL without fetch(), which the Content-Security-Policy refuses for data: URLs. */
export function dataUrlToBlob(url: string): Blob {
  const comma = url.indexOf(',');
  const header = url.slice(5, comma);
  const type = header.split(';')[0] || 'application/octet-stream';
  const payload = url.slice(comma + 1);
  if (!header.includes(';base64')) return new Blob([decodeURIComponent(payload)], { type });
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}
