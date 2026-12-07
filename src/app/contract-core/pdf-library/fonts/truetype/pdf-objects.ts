/** PDF-side pieces of an embedded TrueType font: the W array, the ToUnicode CMap and the CIDToGIDMap. */

const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');

/** UTF-16BE hex digits of a string. */
export function utf16Hex(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) out += hex4(text.charCodeAt(i));
  return out;
}

/** A stretch of this many consecutive CIDs with one width is written as `first last width`. */
const SAME_WIDTH_RUN = 4;

/**
 * The W array for the CIDs given (widths in thousandths of an em): `c [w1 w2 ...]` for consecutive
 * CIDs, and `first last w` for a stretch of at least four that share one width, whichever is shorter.
 */
export function widthsArray(widths: ReadonlyMap<number, number>): (number | number[])[] {
  const cids = [...widths.keys()].sort((a, b) => a - b);
  const out: (number | number[])[] = [];
  let i = 0;
  while (i < cids.length) {
    let end = i;
    while (end + 1 < cids.length && cids[end + 1] === cids[end] + 1) end++;
    let at = i;
    let list: number[] | null = null;
    while (at <= end) {
      const width = widths.get(cids[at])!;
      let same = at;
      while (same + 1 <= end && widths.get(cids[same + 1]) === width) same++;
      if (same - at + 1 >= SAME_WIDTH_RUN) {
        list = null;
        out.push(cids[at], cids[same], width);
        at = same + 1;
      } else {
        if (!list) {
          list = [];
          out.push(cids[at], list);
        }
        list.push(width);
        at++;
      }
    }
    i = end + 1;
  }
  return out;
}

/** A glyph run that maps consecutive CIDs to consecutive single code units, written as one `bfrange`. */
interface UnicodeRange {
  readonly first: number;
  readonly last: number;
  readonly code: number;
}

/**
 * Splits the entries into single mappings and ranges. A range keeps its CIDs and its code units
 * inside one 256-value block each, since a range only counts up the last byte.
 */
function unicodeRanges(entries: readonly (readonly [number, string])[]): {
  chars: (readonly [number, string])[];
  ranges: UnicodeRange[];
} {
  const chars: (readonly [number, string])[] = [];
  const ranges: UnicodeRange[] = [];
  let i = 0;
  while (i < entries.length) {
    const [cid, text] = entries[i];
    let end = i;
    if (text.length === 1) {
      const code = text.charCodeAt(0);
      while (
        end + 1 < entries.length &&
        entries[end + 1][0] === cid + (end + 1 - i) &&
        entries[end + 1][1].length === 1 &&
        entries[end + 1][1].charCodeAt(0) === code + (end + 1 - i) &&
        (cid + (end + 1 - i)) >> 8 === cid >> 8 &&
        (code + (end + 1 - i)) >> 8 === code >> 8
      )
        end++;
    }
    if (end > i) ranges.push({ first: cid, last: entries[end][0], code: text.charCodeAt(0) });
    else chars.push(entries[i]);
    i = end + 1;
  }
  return { chars, ranges };
}

/** A ToUnicode CMap for two-byte CIDs: `bfchar` for single mappings, then `bfrange` for runs. */
export function toUnicodeCMap(texts: ReadonlyMap<number, string>): string {
  const entries = [...texts].filter(([, t]) => t.length > 0).sort((a, b) => a[0] - b[0]);
  const { chars, ranges } = unicodeRanges(entries);
  const lines = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
  ];
  for (let i = 0; i < chars.length; i += 100) {
    const chunk = chars.slice(i, i + 100);
    lines.push(`${chunk.length} beginbfchar`);
    for (const [cid, text] of chunk) lines.push(`<${hex4(cid)}> <${utf16Hex(text)}>`);
    lines.push('endbfchar');
  }
  for (let i = 0; i < ranges.length; i += 100) {
    const chunk = ranges.slice(i, i + 100);
    lines.push(`${chunk.length} beginbfrange`);
    for (const r of chunk) lines.push(`<${hex4(r.first)}> <${hex4(r.last)}> <${hex4(r.code)}>`);
    lines.push('endbfrange');
  }
  lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  return lines.join('\n') + '\n';
}

/** The CIDToGIDMap stream: two bytes per CID from 0 to the highest mapped CID. */
export function cidToGidMap(map: ReadonlyMap<number, number>): Uint8Array {
  let max = 0;
  for (const cid of map.keys()) max = Math.max(max, cid);
  const out = new Uint8Array((max + 1) * 2);
  for (const [cid, gid] of map) {
    out[cid * 2] = gid >> 8;
    out[cid * 2 + 1] = gid & 0xff;
  }
  return out;
}

/** Six capital letters derived from the glyph set, the subset tag of a font name (ISO 32000 9.6.4). */
export function subsetTag(gids: Iterable<number>): string {
  let h = 0x811c9dc5;
  for (const g of gids) {
    h ^= g & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= g >> 8;
    h = Math.imul(h, 0x01000193);
  }
  let tag = '';
  for (let i = 0; i < 6; i++) {
    tag += String.fromCharCode(65 + ((h >>> 0) % 26));
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  }
  return tag;
}
