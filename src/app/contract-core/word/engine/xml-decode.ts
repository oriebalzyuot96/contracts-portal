/** The longest element nesting accepted in a part; real documents stay far below it. */
export const MAX_XML_DEPTH = 256;

/**
 * The text of an XML part, decoded by its byte order mark, else by how its declaration is
 * written (UTF-16 without a BOM starts "<\0?\0" or "\0<\0?"), else as UTF-8 (XML 1.0 4.3.3).
 */
export function decodeXml(bytes: Uint8Array): string {
  const [a, b] = bytes;
  let encoding = 'utf-8';
  if (a === 0xff && b === 0xfe) encoding = 'utf-16le';
  else if (a === 0xfe && b === 0xff) encoding = 'utf-16be';
  else if (a === 0x3c && b === 0x00) encoding = 'utf-16le';
  else if (a === 0x00 && b === 0x3c) encoding = 'utf-16be';
  let decoder = decoders.get(encoding);
  if (!decoder) decoders.set(encoding, (decoder = new TextDecoder(encoding)));
  return decoder.decode(bytes);
}

/** One decoder per encoding; a decode call without `stream` leaves no state behind. */
const decoders = new Map<string, TextDecoder>();

/**
 * How deeply the elements of an XML text nest, stopping as soon as it passes `limit`. A linear
 * scan, so a crafted part is refused before the parser and the recursive readers see it.
 */
export function xmlDepthOver(text: string, limit = MAX_XML_DEPTH): boolean {
  let depth = 0;
  let i = text.indexOf('<');
  while (i >= 0) {
    const next = text.charCodeAt(i + 1);
    if (next === 0x21 /* ! */) {
      // Comments, CDATA and declarations hold no elements.
      const close = text.startsWith('<!--', i)
        ? '-->'
        : text.startsWith('<![CDATA[', i)
          ? ']]>'
          : '>';
      const end = text.indexOf(close, i + 2);
      if (end < 0) return false;
      i = text.indexOf('<', end + close.length);
      continue;
    }
    if (next === 0x3f /* ? */) {
      const end = text.indexOf('?>', i + 2);
      if (end < 0) return false;
      i = text.indexOf('<', end + 2);
      continue;
    }
    const end = tagEnd(text, i + 1);
    if (end < 0) return false;
    if (next === 0x2f /* / */) depth--;
    else if (text.charCodeAt(end - 1) !== 0x2f) {
      depth++;
      if (depth > limit) return true;
    }
    i = text.indexOf('<', end + 1);
  }
  return false;
}

/** The index of the '>' closing a tag, skipping quoted attribute values; -1 when it never closes. */
function tagEnd(text: string, from: number): number {
  let quote = 0;
  for (let j = from; j < text.length; j++) {
    const c = text.charCodeAt(j);
    if (quote) {
      if (c === quote) quote = 0;
    } else if (c === 0x22 || c === 0x27) quote = c;
    else if (c === 0x3e) return j;
  }
  return -1;
}
