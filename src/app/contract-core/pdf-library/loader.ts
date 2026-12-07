/**
 * Reads a file's cross-reference information into a {@link PdfContext}: classic tables, xref
 * streams, hybrid files (a table with /XRefStm), incremental updates (/Prev chains, newest entry
 * wins), and, when any of that is missing or broken, an index rebuilt by scanning the file for
 * `n g obj` headers. Object streams are decoded here, once, with the native Flate decoder.
 */
import { PdfContext } from './context';
import { XrefEntryKind } from './enums/xref-entry-kind.enum';
import type { LoadReport } from './types/loader.types';
import { PdfLimitError, PdfParseError } from './errors';
import { decodeStreamAsync } from './filters/decode';
import { PDF_LIMITS } from './constants/limits.constants';
import { PdfArray, PdfDict, PdfNumber, PdfStream, type PdfObject } from './objects';
import { ascii, indexOfBytes, lastIndexOfBytes, PdfParser } from './parser';
import { CHAR_CLASS } from './constants/parser.constants';

const STARTXREF = ascii('startxref');
const TRAILER = ascii('trailer');
const HEADER = ascii('%PDF-');

function mergeTrailer(context: PdfContext, dict: PdfDict): void {
  const info = context.trailerInfo;
  info.Root ??= dict.get('Root');
  info.Info ??= dict.get('Info');
  info.ID ??= dict.get('ID');
  info.Encrypt ??= dict.get('Encrypt');
  const size = dict.number('Size');
  if (size !== undefined && size > 0) context.noteObjectNumber(size - 1);
}

function readTable(parser: PdfParser, context: PdfContext): PdfDict | null {
  const { bytes } = parser;
  for (;;) {
    parser.skipSpace();
    const save = parser.pos;
    const word = parser.keyword();
    if (word === 'trailer') {
      const trailer = parser.object();
      return trailer instanceof PdfDict ? trailer : null;
    }
    parser.pos = save;
    const first = parser.unsignedInt();
    parser.skipSpace();
    const count = parser.unsignedInt();
    if (first < 0 || count < 0) return null;
    for (let i = 0; i < count; i++) {
      parser.skipSpace();
      const offset = parser.unsignedInt();
      parser.skipSpace();
      const generation = parser.unsignedInt();
      parser.skipSpace();
      const type = bytes[parser.pos++];
      if (offset < 0 || generation < 0) return null;
      const objectNumber = first + i;
      if (context.hasXrefEntry(objectNumber)) continue;
      if (type === 0x6e)
        context.setXrefEntry(objectNumber, { kind: XrefEntryKind.Offset, offset, generation });
      else if (type === 0x66 && objectNumber > 0)
        context.setXrefEntry(objectNumber, { kind: XrefEntryKind.Free });
    }
  }
}

async function readXrefStream(stream: PdfStream, context: PdfContext): Promise<void> {
  const dict = stream.dict;
  const widths = dict.lookupMaybe('W', PdfArray)?.asNumbers() ?? [];
  if (widths.length < 3 || widths.some(w => !Number.isInteger(w) || w < 0 || w > 8))
    throw new PdfParseError('Bad /W in xref stream');
  const size = dict.number('Size') ?? 0;
  const index = dict.lookupMaybe('Index', PdfArray)?.asNumbers() ?? [0, size];
  const data = await decodeStreamAsync(stream);
  const rowLength = widths[0] + widths[1] + widths[2];
  if (!rowLength) return;
  let at = 0;
  const field = (width: number, fallback: number) => {
    if (!width) return fallback;
    let value = 0;
    for (let k = 0; k < width; k++) value = value * 256 + data[at++];
    return value;
  };
  for (let s = 0; s + 1 < index.length; s += 2) {
    const first = index[s];
    const count = index[s + 1];
    for (let i = 0; i < count && at + rowLength <= data.length; i++) {
      const type = field(widths[0], 1);
      const a = field(widths[1], 0);
      const b = field(widths[2], 0);
      const objectNumber = first + i;
      if (context.hasXrefEntry(objectNumber)) continue;
      if (type === 1)
        context.setXrefEntry(objectNumber, {
          kind: XrefEntryKind.Offset,
          offset: a,
          generation: b,
        });
      else if (type === 2)
        context.setXrefEntry(objectNumber, { kind: XrefEntryKind.Compressed, stream: a, index: b });
      else if (type === 0 && objectNumber > 0)
        context.setXrefEntry(objectNumber, { kind: XrefEntryKind.Free });
    }
  }
}

/** Follows the chain of sections from `start`. Throws when the chain is unreadable. */
async function readSections(
  context: PdfContext,
  start: number,
  shift: number,
  report: LoadReport
): Promise<void> {
  const { bytes } = context;
  const seen = new Set<number>();
  let offset: number | undefined = start;
  let first = true;
  while (offset !== undefined) {
    if (seen.size >= PDF_LIMITS.maxXrefSections)
      throw new PdfLimitError('Too many cross-reference sections');
    let at: number = offset;
    const parser: PdfParser = new PdfParser(bytes, context, at);
    parser.skipSpace();
    if (indexOfBytes(bytes, ascii('xref'), parser.pos, parser.pos + 4) !== parser.pos && shift) {
      at = offset + shift;
      parser.pos = at;
      parser.skipSpace();
    }
    if (seen.has(at)) break;
    seen.add(at);
    report.sections.push(at);
    let trailer: PdfDict | null = null;
    if (parser.keyword() === 'xref') {
      if (first) report.xrefStream = false;
      trailer = readTable(parser, context);
      if (!trailer) throw new PdfParseError('Unreadable xref table', at);
      const hybrid = trailer.get('XRefStm');
      if (hybrid instanceof PdfNumber) {
        const object = new PdfParser(
          bytes,
          context,
          hybrid.value + (hybrid.value < shift ? shift : 0)
        ).indirectObject()?.object;
        if (object instanceof PdfStream) await readXrefStream(object, context);
      }
    } else {
      parser.pos = at;
      const parsed: ReturnType<PdfParser['indirectObject']> = parser.indirectObject();
      if (!(parsed?.object instanceof PdfStream) || parsed.object.dict.name('Type') !== 'XRef')
        throw new PdfParseError('No xref at startxref offset', at);
      if (first) report.xrefStream = true;
      await readXrefStream(parsed.object, context);
      trailer = parsed.object.dict;
    }
    if (!trailer) break;
    mergeTrailer(context, trailer);
    first = false;
    const prev: PdfObject | undefined = trailer.get('Prev');
    offset =
      prev instanceof PdfNumber && Number.isInteger(prev.value) && prev.value >= 0
        ? prev.value
        : undefined;
  }
}

/** Offsets of every `n g obj` header in the file; for repeated numbers the last one (the newest) wins. */
export function scanObjects(bytes: Uint8Array): Map<number, number> {
  const offsets = new Map<number, number>();
  const n = bytes.length;
  for (let i = 1; i + 2 < n; i++) {
    if (bytes[i] !== 0x6f || bytes[i + 1] !== 0x62 || bytes[i + 2] !== 0x6a) continue;
    if (i + 3 < n && CHAR_CLASS[bytes[i + 3]] === 0) continue;
    let p = i - 1;
    if (CHAR_CLASS[bytes[p]] !== 1) continue;
    while (p > 0 && CHAR_CLASS[bytes[p]] === 1) p--;
    const genEnd = p;
    while (p >= 0 && bytes[p] >= 0x30 && bytes[p] <= 0x39) p--;
    if (p === genEnd || p < 0 || CHAR_CLASS[bytes[p]] !== 1) continue;
    while (p > 0 && CHAR_CLASS[bytes[p]] === 1) p--;
    const numEnd = p;
    while (p >= 0 && bytes[p] >= 0x30 && bytes[p] <= 0x39) p--;
    if (p === numEnd) continue;
    if (p >= 0 && CHAR_CLASS[bytes[p]] === 0) continue;
    let objectNumber = 0;
    for (let k = p + 1; k <= numEnd; k++) objectNumber = objectNumber * 10 + bytes[k] - 0x30;
    if (objectNumber > 0 && objectNumber <= PDF_LIMITS.maxObjectNumber)
      offsets.set(objectNumber, p + 1);
  }
  return offsets;
}

/** Rebuilds the index from a scan: object offsets, trailers, xref streams' trailers and object streams. */
async function recover(
  context: PdfContext,
  beforeObjectStreams?: (context: PdfContext) => Promise<void>
): Promise<void> {
  const { bytes } = context;
  const offsets = scanObjects(bytes);
  for (const [objectNumber, offset] of offsets)
    context.setXrefEntry(objectNumber, { kind: XrefEntryKind.Offset, offset, generation: 0 });
  for (
    let at = lastIndexOfBytes(bytes, TRAILER);
    at >= 0;
    at = lastIndexOfBytes(bytes, TRAILER, at - 1)
  ) {
    try {
      const trailer = new PdfParser(bytes, context, at + TRAILER.length).object();
      if (trailer instanceof PdfDict) mergeTrailer(context, trailer);
    } catch {
      // A damaged trailer is skipped; an older one or the catalog search may still give the root.
    }
    if (context.trailerInfo.Root) break;
  }
  await beforeObjectStreams?.(context);
  const objectStreams: { objectNumber: number; stream: PdfStream }[] = [];
  for (const objectNumber of offsets.keys()) {
    const object = context.getObject(objectNumber);
    if (!(object instanceof PdfStream)) continue;
    const type = object.dict.name('Type');
    if (type === 'XRef') mergeTrailer(context, object.dict);
    else if (type === 'ObjStm') objectStreams.push({ objectNumber, stream: object });
  }
  for (const { objectNumber, stream } of objectStreams) {
    try {
      const data = await decodeStreamAsync(stream);
      const count = stream.dict.number('N') ?? 0;
      context.setObjectStream(objectNumber, data, count, stream.dict.number('First') ?? 0);
      const parser = new PdfParser(data, context, 0);
      for (let i = 0; i < count; i++) {
        parser.skipSpace();
        const num = parser.unsignedInt();
        parser.skipSpace();
        if (parser.unsignedInt() < 0 || num < 0) break;
        // Of two definitions the one later in the file is the newer (an incremental update).
        const topLevel = offsets.get(num);
        if (topLevel === undefined || topLevel < (offsets.get(objectNumber) ?? 0))
          context.setXrefEntry(num, {
            kind: XrefEntryKind.Compressed,
            stream: objectNumber,
            index: i,
          });
      }
    } catch (error) {
      if (error instanceof PdfLimitError) throw error;
    }
  }
  if (!(context.lookup(context.trailerInfo.Root) instanceof PdfDict)) {
    context.trailerInfo.Root = undefined;
    for (const [objectNumber, entry] of context.xrefEntries()) {
      if (entry.kind === XrefEntryKind.Free) continue;
      const object = context.getObject(objectNumber);
      if (object instanceof PdfDict && object.name('Type') === 'Catalog') {
        context.trailerInfo.Root = context.ref(objectNumber, context.generationOf(objectNumber));
        break;
      }
    }
  }
  context.repairs.push('Rebuilt the cross-reference index by scanning the file for objects');
}

async function decodeObjectStreams(context: PdfContext): Promise<void> {
  const numbers = context.objectStreamNumbers();
  const batch = 16;
  for (let i = 0; i < numbers.length; i += batch) {
    await Promise.all(
      numbers.slice(i, i + batch).map(async objectNumber => {
        const stream = context.getObject(objectNumber);
        if (!(stream instanceof PdfStream)) {
          context.setObjectStream(objectNumber, null, 0, 0);
          return;
        }
        try {
          const data = await decodeStreamAsync(stream);
          context.setObjectStream(
            objectNumber,
            data,
            stream.dict.number('N') ?? 0,
            stream.dict.number('First') ?? 0
          );
        } catch (error) {
          if (error instanceof PdfLimitError) throw error;
          context.setObjectStream(objectNumber, null, 0, 0);
        }
      })
    );
  }
}

/** Reads the file's index into a new context. Never throws for damage it can recover from. */
export async function loadContext(
  bytes: Uint8Array,
  beforeObjectStreams?: (context: PdfContext) => Promise<void>
): Promise<{ context: PdfContext; report: LoadReport }> {
  const context = new PdfContext(bytes);
  const headerOffset = Math.max(0, indexOfBytes(bytes, HEADER, 0, Math.min(bytes.length, 1024)));
  const versionMatch = /^%PDF-(\d\.\d)/.exec(
    String.fromCharCode(...bytes.subarray(headerOffset, headerOffset + 8))
  );
  const report: LoadReport = {
    headerOffset,
    version: versionMatch?.[1] ?? '1.7',
    startXref: -1,
    xrefStream: false,
    sections: [],
  };
  if (indexOfBytes(bytes, HEADER, 0, Math.min(bytes.length, 1024)) < 0) {
    if (scanObjects(bytes).size === 0)
      throw new PdfParseError('Not a PDF: no header and no objects');
    context.repairs.push('The file has no %PDF header');
  }
  const startAt = lastIndexOfBytes(bytes, STARTXREF);
  let indexed = false;
  if (startAt >= 0) {
    const parser = new PdfParser(bytes, context, startAt + STARTXREF.length);
    parser.skipSpace();
    const offset = parser.unsignedInt();
    if (offset >= 0) {
      try {
        await readSections(context, offset, headerOffset, report);
        report.startXref = offset;
        await beforeObjectStreams?.(context);
        await decodeObjectStreams(context);
        indexed = context.lookup(context.trailerInfo.Root) instanceof PdfDict;
      } catch (error) {
        if (error instanceof PdfLimitError) throw error;
        indexed = false;
      }
    }
  }
  if (!indexed) {
    const fresh = new PdfContext(bytes);
    await recover(fresh, beforeObjectStreams);
    if (!(fresh.lookup(fresh.trailerInfo.Root) instanceof PdfDict))
      throw new PdfParseError('No document catalog found');
    report.startXref = -1;
    report.sections = [];
    fresh.setRecoveryScan(() => scanObjects(bytes));
    return { context: fresh, report };
  }
  context.headerShift = headerOffset;
  context.setRecoveryScan(() => scanObjects(bytes));
  return { context, report };
}

export type { LoadReport } from './types/loader.types';
