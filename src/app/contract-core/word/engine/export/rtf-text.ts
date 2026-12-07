/** Text and byte encoding for Rich Text Format: escapes, Unicode as \u keywords, pictures as hex. */

/** Text as RTF: braces and backslashes escaped, anything above ASCII as a signed 16-bit \uN? with a ? stand-in. */
export function rtfText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x5c || c === 0x7b || c === 0x7d) out += '\\' + text[i];
    else if (c === 0x0a || c === 0x0d) out += '\\line ';
    else if (c === 0x09) out += '\\tab ';
    else if (c >= 0x20 && c < 0x7f) out += text[i];
    else if (c >= 0x7f) out += `\\u${c > 0x7fff ? c - 0x10000 : c}?`;
  }
  return out;
}

/** Bytes as lowercase hex, 64 characters to a line, for \pict data. */
export function hexLines(bytes: Uint8Array): string {
  const parts: string[] = [];
  let line = '';
  for (const b of bytes) {
    line += (b < 16 ? '0' : '') + b.toString(16);
    if (line.length >= 64) {
      parts.push(line);
      line = '';
    }
  }
  if (line) parts.push(line);
  return parts.join('\r\n');
}

/** Pixels (96 per inch) as twips. */
export const pxToTwips = (px: number): number => Math.round(px * 15);

/** The width and height of a PNG or JPEG in pixels; null for other data. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: v.getUint32(16), height: v.getUint32(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      const length = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
        return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
      i += 2 + length;
    }
  }
  return null;
}
