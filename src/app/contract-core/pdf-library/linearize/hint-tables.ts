/**
 * The primary hint stream of a linearized file: the page offset hint table (ISO 32000-1 F.4.1)
 * followed by the shared object hint table (F.4.2), both bit-packed. Each item is written for
 * every page (or group) in turn and every such run starts on a byte boundary, as Acrobat and
 * qpdf read it. Content stream offsets are written as 0 and content lengths as the page length,
 * the reading Acrobat uses.
 */
import { BitReader, BitWriter, bitsNeeded } from './bit-stream';
import type { HintTables, PageHint, SharedGroupHint } from '../types/linearize.types';

const min = (values: number[]) => (values.length ? Math.min(...values) : 0);
const max = (values: number[]) => (values.length ? Math.max(...values) : 0);

function writeRun(writer: BitWriter, values: number[], bits: number): void {
  for (const value of values) writer.write(value, bits);
  writer.align();
}

function readRun(reader: BitReader, count: number, bits: number): number[] {
  const values: number[] = [];
  for (let i = 0; i < count; i++) values.push(reader.read(bits));
  reader.align();
  return values;
}

/** The hint stream's decoded bytes and the offset of its shared object table (the /S entry). */
export function encodeHintTables(tables: HintTables): { data: Uint8Array; sharedOffset: number } {
  const writer = new BitWriter();
  const pages = tables.pages;
  const objects = pages.map(p => p.objectCount);
  const lengths = pages.map(p => p.length);
  const leastObjects = min(objects);
  const leastLength = min(lengths);
  const objectBits = bitsNeeded(max(objects) - leastObjects);
  const lengthBits = bitsNeeded(max(lengths) - leastLength);
  const sharedCountBits = bitsNeeded(max(pages.map(p => p.sharedIdentifiers.length)));
  const sharedIdBits = bitsNeeded(max(pages.flatMap(p => p.sharedIdentifiers)));
  writer.write(leastObjects, 32);
  writer.write(tables.firstPageOffset, 32);
  writer.write(objectBits, 16);
  writer.write(leastLength, 32);
  writer.write(lengthBits, 16);
  writer.write(0, 32);
  writer.write(0, 16);
  writer.write(leastLength, 32);
  writer.write(lengthBits, 16);
  writer.write(sharedCountBits, 16);
  writer.write(sharedIdBits, 16);
  writer.write(0, 16);
  writer.write(1, 16);
  writeRun(
    writer,
    objects.map(n => n - leastObjects),
    objectBits
  );
  writeRun(
    writer,
    lengths.map(n => n - leastLength),
    lengthBits
  );
  writeRun(
    writer,
    pages.map(p => p.sharedIdentifiers.length),
    sharedCountBits
  );
  writeRun(
    writer,
    pages.flatMap(p => p.sharedIdentifiers),
    sharedIdBits
  );
  writeRun(
    writer,
    lengths.map(n => n - leastLength),
    lengthBits
  );
  writer.align();
  const sharedOffset = writer.length;
  const groups = tables.groups;
  const groupLengths = groups.map(g => g.length);
  const leastGroup = min(groupLengths);
  const groupLengthBits = bitsNeeded(max(groupLengths) - leastGroup);
  const groupObjectBits = bitsNeeded(max(groups.map(g => g.objectCount - 1)));
  writer.write(tables.firstSharedObject, 32);
  writer.write(tables.firstSharedOffset, 32);
  writer.write(tables.firstPageGroupCount, 32);
  writer.write(groups.length, 32);
  writer.write(groupObjectBits, 16);
  writer.write(leastGroup, 32);
  writer.write(groupLengthBits, 16);
  writeRun(
    writer,
    groupLengths.map(n => n - leastGroup),
    groupLengthBits
  );
  writeRun(
    writer,
    groups.map(() => 0),
    1
  );
  writeRun(
    writer,
    groups.map(g => g.objectCount - 1),
    groupObjectBits
  );
  return { data: writer.result(), sharedOffset };
}

/** Reads a decoded hint stream back; `sharedOffset` is its /S entry. */
export function decodeHintTables(
  data: Uint8Array,
  sharedOffset: number,
  pageCount: number
): HintTables {
  const reader = new BitReader(data);
  const leastObjects = reader.read(32);
  const firstPageOffset = reader.read(32);
  const objectBits = reader.read(16);
  const leastLength = reader.read(32);
  const lengthBits = reader.read(16);
  const leastContentOffset = reader.read(32);
  const contentOffsetBits = reader.read(16);
  const leastContentLength = reader.read(32);
  const contentLengthBits = reader.read(16);
  const sharedCountBits = reader.read(16);
  const sharedIdBits = reader.read(16);
  const numeratorBits = reader.read(16);
  reader.read(16);
  const objects = readRun(reader, pageCount, objectBits);
  const lengths = readRun(reader, pageCount, lengthBits);
  const sharedCounts = readRun(reader, pageCount, sharedCountBits);
  const identifiers = sharedCounts.map(count => {
    const ids: number[] = [];
    for (let i = 0; i < count; i++) ids.push(reader.read(sharedIdBits));
    return ids;
  });
  reader.align();
  for (const count of sharedCounts) for (let i = 0; i < count; i++) reader.read(numeratorBits);
  reader.align();
  const contentOffsets = readRun(reader, pageCount, contentOffsetBits);
  const contentLengths = readRun(reader, pageCount, contentLengthBits);
  const pages: PageHint[] = objects.map((n, i) => ({
    objectCount: n + leastObjects,
    length: lengths[i] + leastLength,
    sharedIdentifiers: identifiers[i],
    contentOffset: contentOffsets[i] + leastContentOffset,
    contentLength: contentLengths[i] + leastContentLength,
  }));
  const shared = new BitReader(data, sharedOffset);
  const firstSharedObject = shared.read(32);
  const firstSharedOffset = shared.read(32);
  const firstPageGroupCount = shared.read(32);
  const groupCount = shared.read(32);
  const groupObjectBits = shared.read(16);
  const leastGroup = shared.read(32);
  const groupLengthBits = shared.read(16);
  const groupLengths = readRun(shared, groupCount, groupLengthBits);
  const signed = readRun(shared, groupCount, 1);
  for (const flag of signed) if (flag) shared.read(128);
  shared.align();
  const groupObjects = readRun(shared, groupCount, groupObjectBits);
  const groups: SharedGroupHint[] = groupLengths.map((n, i) => ({
    length: n + leastGroup,
    objectCount: groupObjects[i] + 1,
  }));
  return {
    firstPageOffset,
    pages,
    firstSharedObject,
    firstSharedOffset,
    firstPageGroupCount,
    groups,
  };
}

/** Where each page starts by the hint table, in real file offsets (`hint` is /H). */
export function hintedPageOffsets(tables: HintTables, hint: [number, number]): number[] {
  const offsets: number[] = [];
  let at = tables.firstPageOffset;
  for (const page of tables.pages) {
    offsets.push(at >= hint[0] ? at + hint[1] : at);
    at += page.length;
  }
  return offsets;
}
