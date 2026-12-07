/**
 * A reader for compound files ([MS-CFB]): the container of Word 97-2003 documents and of
 * password-protected Office files. It reads version 3 (512-byte sectors) and version 4
 * (4096-byte sectors), follows the DIFAT, FAT and mini FAT chains and walks the directory tree.
 * This folder is the only shared entry point to compound files, so other code depends on
 * `isCompoundFile` (signature.ts, small enough for the first download), `readCompoundFile` and,
 * for encrypted files, `writeCfb` (write.ts) alone.
 */
import { isCompoundFile } from './signature';

export { isCompoundFile };

const END_OF_CHAIN = 0xfffffffe;
const FREE = 0xffffffff;
const NO_STREAM = 0xffffffff;
const HEADER_DIFAT = 109;
const DIR_ENTRY = 128;

/** Why a compound file could not be read. */
export class CompoundFileError extends Error {}

/** The streams of a compound file, by path ("WordDocument", "ObjectPool/_1/\u0001Ole"). */
export interface CompoundFile {
  /** Stream paths, storages separated by "/". */
  paths(): string[];
  /** A stream's bytes, or null when there is none at that path (names match without case). */
  stream(path: string): Uint8Array | null;
}

interface DirEntry {
  name: string;
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

export function readCompoundFile(data: Uint8Array): CompoundFile {
  if (!isCompoundFile(data)) throw new CompoundFileError('not a compound file');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u32 = (o: number) => view.getUint32(o, true);
  const sectorShift = view.getUint16(0x1e, true);
  if (sectorShift !== 9 && sectorShift !== 12) throw new CompoundFileError('bad sector size');
  const sectorSize = 1 << sectorShift;
  const miniShift = view.getUint16(0x20, true);
  const miniSize = 1 << miniShift;
  const fatCount = u32(0x2c);
  const firstDir = u32(0x30);
  const miniCutoff = u32(0x38);
  const firstMiniFat = u32(0x3c);
  const miniFatCount = u32(0x40);
  let difatSector = u32(0x44);
  let difatCount = u32(0x48);

  const sectorOffset = (n: number) => (n + 1) * sectorSize;
  const sectorFits = (n: number) => sectorOffset(n) < data.length;

  // The DIFAT lists the sectors that hold the FAT: 109 in the header, the rest in chained sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < HEADER_DIFAT && fatSectors.length < fatCount; i++) {
    const s = u32(0x4c + i * 4);
    if (s !== FREE && s !== END_OF_CHAIN) fatSectors.push(s);
  }
  const perDifat = sectorSize / 4 - 1;
  const seenDifat = new Set<number>();
  while (difatCount-- > 0 && difatSector !== END_OF_CHAIN && difatSector !== FREE && !seenDifat.has(difatSector)) {
    seenDifat.add(difatSector);
    if (!sectorFits(difatSector)) break;
    const base = sectorOffset(difatSector);
    for (let i = 0; i < perDifat && fatSectors.length < fatCount; i++) {
      const s = u32(base + i * 4);
      if (s !== FREE && s !== END_OF_CHAIN) fatSectors.push(s);
    }
    difatSector = u32(base + perDifat * 4);
  }

  const perSector = sectorSize / 4;
  const fat = new Uint32Array(fatSectors.length * perSector);
  fatSectors.forEach((s, i) => {
    if (!sectorFits(s)) return;
    const base = sectorOffset(s);
    const count = Math.min(perSector, Math.floor((data.length - base) / 4));
    for (let j = 0; j < count; j++) fat[i * perSector + j] = u32(base + j * 4);
  });

  /** The sectors of a chain, stopping at a loop or a sector outside the table. */
  const chain = (start: number, table: Uint32Array): number[] => {
    const out: number[] = [];
    const seen = new Set<number>();
    let s = start;
    while (s !== END_OF_CHAIN && s < table.length && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      s = table[s];
    }
    return out;
  };
  const readChain = (start: number, size: number): Uint8Array => {
    const out = new Uint8Array(size);
    let pos = 0;
    for (const s of chain(start, fat)) {
      if (pos >= size) break;
      const base = sectorOffset(s);
      const n = Math.min(sectorSize, size - pos, Math.max(0, data.length - base));
      out.set(data.subarray(base, base + n), pos);
      pos += n;
    }
    return out;
  };

  const dirSectors = chain(firstDir, fat);
  const dirBytes = readChain(firstDir, dirSectors.length * sectorSize);
  const dv = new DataView(dirBytes.buffer);
  const entries: DirEntry[] = [];
  for (let o = 0; o + DIR_ENTRY <= dirBytes.length; o += DIR_ENTRY) {
    const nameLen = Math.min(64, dv.getUint16(o + 0x40, true));
    let name = '';
    for (let i = 0; i + 2 < nameLen; i += 2) name += String.fromCharCode(dv.getUint16(o + i, true));
    entries.push({
      name,
      type: dirBytes[o + 0x42],
      left: dv.getUint32(o + 0x44, true),
      right: dv.getUint32(o + 0x48, true),
      child: dv.getUint32(o + 0x4c, true),
      start: dv.getUint32(o + 0x74, true),
      // Version 3 files may leave garbage in the high half of the size.
      size: sectorShift === 9 ? dv.getUint32(o + 0x78, true) : dv.getUint32(o + 0x78, true) + dv.getUint32(o + 0x7c, true) * 0x100000000,
    });
  }
  const root = entries[0];
  if (!root || root.type !== 5) throw new CompoundFileError('no root entry');

  let mini: Uint8Array | null = null;
  const miniStream = (): Uint8Array => (mini ??= readChain(root.start, root.size));
  const miniFatBytes = readChain(firstMiniFat, miniFatCount * sectorSize);
  const miniFat = new Uint32Array(miniFatBytes.length / 4);
  const mv = new DataView(miniFatBytes.buffer);
  for (let i = 0; i < miniFat.length; i++) miniFat[i] = mv.getUint32(i * 4, true);
  const readMini = (start: number, size: number): Uint8Array => {
    const out = new Uint8Array(size);
    let pos = 0;
    for (const s of chain(start, miniFat)) {
      if (pos >= size) break;
      const base = s * miniSize;
      const stream = miniStream();
      const n = Math.min(miniSize, size - pos, Math.max(0, stream.length - base));
      out.set(stream.subarray(base, base + n), pos);
      pos += n;
    }
    return out;
  };

  // Each storage's children form a tree through left and right siblings.
  const streams = new Map<string, DirEntry>();
  const visited = new Set<number>();
  const walk = (id: number, prefix: string) => {
    const stack = [id];
    while (stack.length) {
      const i = stack.pop()!;
      if (i === NO_STREAM || i >= entries.length || visited.has(i)) continue;
      visited.add(i);
      const e = entries[i];
      stack.push(e.left, e.right);
      const path = prefix + e.name;
      if (e.type === 2) streams.set(path.toLowerCase(), { ...e, name: path });
      else if (e.type === 1) walk(e.child, path + '/');
    }
  };
  walk(root.child, '');

  const cache = new Map<string, Uint8Array>();
  return {
    paths: () => [...streams.values()].map((e) => e.name),
    stream(path: string) {
      const key = path.toLowerCase();
      const e = streams.get(key);
      if (!e) return null;
      let bytes = cache.get(key);
      if (!bytes) {
        const size = Math.min(e.size, data.length * 2);
        bytes = size < miniCutoff ? readMini(e.start, size) : readChain(e.start, size);
        cache.set(key, bytes);
      }
      return bytes;
    },
  };
}
