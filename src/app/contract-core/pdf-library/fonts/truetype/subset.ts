/**
 * TrueType subsetting: keeps .notdef, the used glyphs and the glyphs their composites reference,
 * renumbers them compactly, and rebuilds glyf, loca, hmtx, hhea, maxp, head, post and cmap. Hinting
 * tables (cvt, fpgm, prep, gasp) and name/OS/2 are carried over; layout tables are dropped since a
 * PDF viewer draws glyph ids directly. Table checksums and head.checkSumAdjustment are recomputed.
 */
import { BinaryReader, BinaryWriter } from './binary-reader';
import { buildCmap } from './cmap';
import { FontParseError } from './font-errors';
import { TableTag } from '../../enums/fonts-table-tag.enum';
import { readComponents, type SfntFont } from './sfnt';
import type { SubsetResult, TableOffset } from '../../types/fonts-subset.types';

const COPIED_TABLES = [
  TableTag.Os2,
  TableTag.Cvt,
  TableTag.Fpgm,
  TableTag.Gasp,
  TableTag.Name,
  TableTag.Prep,
];

export function tableChecksum(data: Uint8Array): number {
  let sum = 0;
  const full = data.length & ~3;
  for (let i = 0; i < full; i += 4)
    sum = (sum + ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3])) >>> 0;
  if (full < data.length) {
    let last = 0;
    for (let k = 0; k < 4; k++) last = (last << 8) | (full + k < data.length ? data[full + k] : 0);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum;
}

/**
 * Builds the subset font. `cmap` maps code points to original glyph ids; only entries whose glyph
 * is kept are written.
 */
export function subsetTrueType(
  font: SfntFont,
  used: Iterable<number>,
  cmap: ReadonlyMap<number, number> = new Map()
): SubsetResult {
  if (font.isCff) throw new FontParseError('CFF-flavoured fonts are embedded whole, not subset');
  const kept = [...font.closure(used)].filter(g => g < font.numGlyphs).sort((a, b) => a - b);
  const glyphMap = new Map<number, number>();
  kept.forEach((old, index) => glyphMap.set(old, index));
  const n = kept.length;

  const glyf = new BinaryWriter();
  const loca = new BinaryWriter();
  for (const old of kept) {
    loca.u32(glyf.length);
    const source = font.glyphBytes(old);
    if (!source.length) continue;
    const copy = source.slice();
    for (const component of readComponents(source)) {
      const mapped = glyphMap.get(component.glyph) ?? 0;
      copy[component.indexOffset] = mapped >> 8;
      copy[component.indexOffset + 1] = mapped & 0xff;
    }
    glyf.bytes(copy).pad(4);
  }
  loca.u32(glyf.length);

  const hmtx = new BinaryWriter();
  for (const old of kept) hmtx.u16(font.advance(old)).i16(font.leftSideBearing(old));

  const head = font.tableBytes(TableTag.Head)!.slice(0, 54);
  if (head.length < 54) throw new FontParseError('head table too short');
  head.set([0, 0, 0, 0], 8);
  head[50] = 0;
  head[51] = 1;

  const hhea = font.tableBytes(TableTag.Hhea)!.slice(0, 36);
  hhea[34] = n >> 8;
  hhea[35] = n & 0xff;
  let maxAdvance = 0;
  for (const old of kept) maxAdvance = Math.max(maxAdvance, font.advance(old));
  hhea[10] = maxAdvance >> 8;
  hhea[11] = maxAdvance & 0xff;

  const maxp = font.tableBytes(TableTag.Maxp)!.slice();
  maxp[4] = n >> 8;
  maxp[5] = n & 0xff;

  const tables = new Map<string, Uint8Array>([
    [TableTag.Cmap, buildCmap(new Map([...cmap].map(([cp, g]) => [cp, glyphMap.get(g) ?? 0])))],
    [TableTag.Glyf, glyf.toBytes()],
    [TableTag.Head, head],
    [TableTag.Hhea, hhea],
    [TableTag.Hmtx, hmtx.toBytes()],
    [TableTag.Loca, loca.toBytes()],
    [TableTag.Maxp, maxp],
  ]);
  const post = font.tableBytes(TableTag.Post);
  if (post && post.length >= 32) {
    const p = post.slice(0, 32);
    p.set([0, 3, 0, 0], 0);
    tables.set(TableTag.Post, p);
  }
  for (const tag of COPIED_TABLES) {
    const bytes = font.tableBytes(tag);
    if (bytes) tables.set(tag, bytes);
  }
  return { bytes: assembleSfnt(tables, 0x00010000), glyphMap, numGlyphs: n };
}

/** Writes an sfnt file from tables, with checksums and head.checkSumAdjustment. */
export function assembleSfnt(tables: ReadonlyMap<string, Uint8Array>, version: number): Uint8Array {
  const tags = [...tables.keys()].sort();
  const count = tags.length;
  let searchRange = 1;
  let entrySelector = 0;
  while (searchRange * 2 <= count) {
    searchRange *= 2;
    entrySelector++;
  }
  searchRange *= 16;
  const out = new BinaryWriter();
  out
    .u32(version)
    .u16(count)
    .u16(searchRange)
    .u16(entrySelector)
    .u16(count * 16 - searchRange);
  let offset = 12 + count * 16;
  const records: TableOffset[] = [];
  for (const tag of tags) {
    const data = tables.get(tag)!;
    out.tag(tag).u32(tableChecksum(data)).u32(offset).u32(data.length);
    records.push({ tag, offset });
    offset += (data.length + 3) & ~3;
  }
  for (const tag of tags) out.bytes(tables.get(tag)!).pad(4);
  const bytes = out.toBytes();
  const head = records.find(r => r.tag === TableTag.Head);
  if (head) {
    const adjustment = (0xb1b0afba - tableChecksum(bytes)) >>> 0;
    new DataView(bytes.buffer, bytes.byteOffset).setUint32(head.offset + 8, adjustment);
  }
  return bytes;
}

/** Verifies every table checksum and the whole-file checksum; returns the tags that do not match. */
export function verifyChecksums(bytes: Uint8Array): string[] {
  const r = new BinaryReader(bytes);
  const bad: string[] = [];
  const count = r.u16(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const tag = r.tag(at);
    const data = r.slice(r.u32(at + 8), r.u32(at + 12)).slice();
    if (tag === TableTag.Head) data.set([0, 0, 0, 0], 8);
    if (tableChecksum(data) !== r.u32(at + 4)) bad.push(tag);
  }
  if (tableChecksum(bytes) !== 0xb1b0afba) bad.push('file');
  return bad;
}
