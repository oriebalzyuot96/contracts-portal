/** The cmap table: formats 4 (BMP segments) and 12 (full Unicode groups), looked up by binary search. */
import { BinaryReader, BinaryWriter } from './binary-reader';
import type { CmapCandidate, CmapRun, CmapSegment, CmapTable } from '../../types/fonts-cmap.types';
import { FontLimitError, FontParseError } from './font-errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';

class Format4 implements CmapTable {
  readonly format = 4;
  constructor(
    private readonly r: BinaryReader,
    private readonly segments: CmapSegment[]
  ) {}

  lookup(cp: number): number {
    if (cp < 0 || cp > 0xffff) return 0;
    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = this.segments[mid];
      if (cp > s.end) lo = mid + 1;
      else if (cp < s.start) hi = mid - 1;
      else {
        if (s.rangeOffsetAt < 0) return (cp + s.delta) & 0xffff;
        const at = s.rangeOffsetAt + (cp - s.start) * 2;
        if (!this.r.has(at, 2)) return 0;
        const g = this.r.u16(at);
        return g === 0 ? 0 : (g + s.delta) & 0xffff;
      }
    }
    return 0;
  }
}

class Format12 implements CmapTable {
  readonly format = 12;
  constructor(private readonly groups: Uint32Array) {}

  lookup(cp: number): number {
    let lo = 0;
    let hi = this.groups.length / 3 - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const start = this.groups[mid * 3];
      const end = this.groups[mid * 3 + 1];
      if (cp > end) lo = mid + 1;
      else if (cp < start) hi = mid - 1;
      else {
        const g = this.groups[mid * 3 + 2] + (cp - start);
        return g > 0xffff ? 0 : g;
      }
    }
    return 0;
  }
}

function parseFormat4(r: BinaryReader): Format4 {
  const segX2 = r.u16(6);
  const segCount = segX2 >> 1;
  if (segCount === 0 || segX2 % 2)
    throw new FontParseError('cmap format 4 has a bad segment count', r.base + 6);
  const ends = 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  if (!r.has(14, segX2 * 4 + 2))
    throw new FontParseError('cmap format 4 segment arrays run past the subtable', r.base);
  const segments: CmapSegment[] = [];
  let previousEnd = -1;
  for (let i = 0; i < segCount; i++) {
    const end = r.u16(ends + i * 2);
    const start = r.u16(starts + i * 2);
    const delta = r.u16(deltas + i * 2);
    const rangeOffset = r.u16(ranges + i * 2);
    if (start > end || start <= previousEnd) continue;
    previousEnd = end;
    segments.push({
      start,
      end,
      delta,
      rangeOffsetAt: rangeOffset === 0 ? -1 : ranges + i * 2 + rangeOffset,
    });
  }
  return new Format4(r, segments);
}

function parseFormat12(r: BinaryReader): Format12 {
  const count = r.u32(12);
  if (count > FONT_LIMITS.maxCmapSegments)
    throw new FontLimitError(`cmap has ${count} groups (cap ${FONT_LIMITS.maxCmapSegments})`);
  if (!r.has(16, count * 12))
    throw new FontParseError('cmap format 12 groups run past the subtable', r.base);
  const groups: number[] = [];
  let previousEnd = -1;
  for (let i = 0; i < count; i++) {
    const at = 16 + i * 12;
    const start = r.u32(at);
    const end = r.u32(at + 4);
    const glyph = r.u32(at + 8);
    if (start > end || end > 0x10ffff || start <= previousEnd) continue;
    previousEnd = end;
    groups.push(start, end, glyph);
  }
  return new Format12(Uint32Array.from(groups));
}

/** Picks the best Unicode subtable: full-repertoire format 12 first, then BMP format 4. */
export function parseCmap(cmap: BinaryReader): CmapTable {
  const count = cmap.u16(2);
  const candidates: CmapCandidate[] = [];
  for (let i = 0; i < Math.min(count, 1024); i++) {
    const at = 4 + i * 8;
    if (!cmap.has(at, 8)) break;
    const platform = cmap.u16(at);
    const encoding = cmap.u16(at + 2);
    const offset = cmap.u32(at + 4);
    if (!cmap.has(offset, 4)) continue;
    const format = cmap.u16(offset);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    if (!unicode) continue;
    if (format === 12) candidates.push({ rank: 2, offset });
    else if (format === 4) candidates.push({ rank: 1, offset });
  }
  candidates.sort((a, b) => b.rank - a.rank);
  let lastError: unknown;
  for (const { offset } of candidates) {
    try {
      const format = cmap.u16(offset);
      if (format === 12) {
        const length = cmap.u32(offset + 4);
        return parseFormat12(cmap.sub(offset, Math.min(length, cmap.length - offset)));
      }
      return parseFormat4(cmap.sub(offset));
    } catch (error) {
      if (!(error instanceof FontParseError)) throw error;
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  throw new FontParseError('cmap has no Unicode subtable (format 4 or 12)', cmap.base);
}

/** Builds a cmap with a format 4 subtable (BMP) and a format 12 subtable (everything). */
export function buildCmap(mapping: ReadonlyMap<number, number>): Uint8Array {
  const entries = [...mapping]
    .filter(([cp, g]) => cp >= 0 && cp <= 0x10ffff && g > 0)
    .sort((a, b) => a[0] - b[0]);
  const bmp = entries.filter(([cp]) => cp <= 0xffff);

  const f4 = new BinaryWriter();
  const segs: CmapRun[] = [];
  for (const [cp, g] of bmp) {
    const last = segs[segs.length - 1];
    const delta = (g - cp) & 0xffff;
    if (last && last.end === cp - 1 && last.delta === delta) last.end = cp;
    else segs.push({ start: cp, end: cp, delta });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const segCount = segs.length;
  let searchRange = 1;
  let entrySelector = 0;
  while (searchRange * 2 <= segCount) {
    searchRange *= 2;
    entrySelector++;
  }
  searchRange *= 2;
  f4.u16(4)
    .u16(16 + segCount * 8)
    .u16(0)
    .u16(segCount * 2)
    .u16(searchRange)
    .u16(entrySelector)
    .u16(segCount * 2 - searchRange);
  for (const s of segs) f4.u16(s.end);
  f4.u16(0);
  for (const s of segs) f4.u16(s.start);
  for (const s of segs) f4.u16(s.delta);
  for (let i = 0; i < segCount; i++) f4.u16(0);

  const groups: [number, number, number][] = [];
  for (const [cp, g] of entries) {
    const last = groups[groups.length - 1];
    if (last && last[1] === cp - 1 && last[2] + (cp - last[0]) === g) last[1] = cp;
    else groups.push([cp, cp, g]);
  }
  const f12 = new BinaryWriter();
  f12
    .u16(12)
    .u16(0)
    .u32(16 + groups.length * 12)
    .u32(0)
    .u32(groups.length);
  for (const [s, e, g] of groups) f12.u32(s).u32(e).u32(g);

  const f4Bytes = f4.toBytes();
  const out = new BinaryWriter();
  const headerSize = 4 + 3 * 8;
  out.u16(0).u16(3);
  out.u16(0).u16(3).u32(headerSize);
  out.u16(3).u16(1).u32(headerSize);
  out
    .u16(3)
    .u16(10)
    .u32(headerSize + f4Bytes.length);
  out.bytes(f4Bytes).bytes(f12.toBytes());
  return out.toBytes();
}
