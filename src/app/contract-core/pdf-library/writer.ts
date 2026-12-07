/**
 * Serializes a document. A full save rewrites the file from the trailer's roots, so objects no
 * page or dictionary points at any more are dropped; by default small objects go into compressed
 * object streams and the index is a compressed xref stream. An incremental save appends only the
 * objects that changed after the original bytes, which stay untouched (signatures stay valid).
 */
import { ByteWriter, yieldToEventLoop } from './byte-writer';
import type { PdfContext } from './context';
import { findDuplicates } from './dedupe';
import { XrefEntryKind } from './enums/xref-entry-kind.enum';
import type { IncrementalInput, Located, ObjectEncryptor, WriteOptions } from './types/writer.types';
import { deflate } from './filters/flate';
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PdfObject,
} from './objects';

const YIELD_EVERY = 2000;

/** Every object reachable from the trailer's roots, by object number. */
export function reachableObjects(
  context: PdfContext,
  roots: (PdfObject | undefined)[]
): Map<number, PdfObject> {
  const found = new Map<number, PdfObject>();
  const stack: PdfObject[] = roots.filter((r): r is PdfObject => r !== undefined);
  while (stack.length) {
    const object = stack.pop()!;
    if (object instanceof PdfRef) {
      if (found.has(object.objectNumber)) continue;
      const target = context.getObject(object.objectNumber);
      if (target === undefined) continue;
      found.set(object.objectNumber, target);
      stack.push(target);
    } else if (object instanceof PdfDict) {
      for (const [, value] of object.rawEntries())
        if (value instanceof PdfRef || value instanceof PdfDict || value instanceof PdfArray)
          stack.push(value);
    } else if (object instanceof PdfArray) {
      for (let i = 0; i < object.size(); i++) {
        const value = object.get(i)!;
        if (value instanceof PdfRef || value instanceof PdfDict || value instanceof PdfArray)
          stack.push(value);
      }
    } else if (object instanceof PdfStream) {
      stack.push(object.dict);
    }
  }
  return found;
}

/** Compresses every stream still waiting for it, a few at a time on the native encoder. */
export async function compressPending(objects: Iterable<PdfObject>): Promise<void> {
  const pending: PdfStream[] = [];
  for (const object of objects)
    if (object instanceof PdfStream && object.pendingCompression) pending.push(object);
  const batch = 32;
  for (let i = 0; i < pending.length; i += batch) {
    await Promise.all(
      pending.slice(i, i + batch).map(async stream => {
        const plain = stream.plainContents ?? new Uint8Array(0);
        const packed = plain.length > 64 ? await deflate(plain) : null;
        if (packed && packed.length < plain.length)
          stream.setEncoded(packed, PdfName.of('FlateDecode'));
        else stream.setEncoded(plain, null);
      })
    );
  }
}

function trailerDict(
  context: PdfContext,
  size: number,
  extra: Record<string, PdfObject> = {}
): PdfDict {
  const dict = new PdfDict(context);
  dict.set('Size', PdfNumber.of(size));
  const info = context.trailerInfo;
  if (info.Root) dict.set('Root', info.Root);
  if (info.Info) dict.set('Info', info.Info);
  if (info.Encrypt) dict.set('Encrypt', info.Encrypt);
  if (info.ID) dict.set('ID', info.ID);
  for (const [key, value] of Object.entries(extra)) dict.set(key, value);
  return dict;
}

function byteWidth(max: number): number {
  let width = 1;
  while (max >= 2 ** (8 * width)) width++;
  return width;
}

async function xrefStreamBytes(
  context: PdfContext,
  entries: Map<number, Located>,
  objectNumber: number,
  offset: number,
  extra: Record<string, PdfObject>,
  sectionNumbers?: number[]
): Promise<PdfStream> {
  entries.set(objectNumber, { kind: XrefEntryKind.Offset, offset, generation: 0 });
  const numbers = sectionNumbers
    ? [...sectionNumbers, objectNumber].sort((a, b) => a - b)
    : [...entries.keys()].sort((a, b) => a - b);
  let maxField = 0;
  for (const n of numbers) {
    const entry = entries.get(n);
    if (entry)
      maxField = Math.max(
        maxField,
        entry.kind === XrefEntryKind.Offset ? entry.offset : entry.stream
      );
  }
  const w1 = byteWidth(maxField);
  const w2 = 2;
  const index: number[] = [];
  const rows: number[] = [];
  const full = !sectionNumbers;
  if (full) numbers.unshift(0);
  for (let i = 0; i < numbers.length; ) {
    const start = numbers[i];
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
    index.push(start, j - i + 1);
    for (let k = i; k <= j; k++) rows.push(numbers[k]);
    i = j + 1;
  }
  const data = new Uint8Array(rows.length * (1 + w1 + w2));
  let at = 0;
  const put = (value: number, width: number) => {
    for (let b = width - 1; b >= 0; b--) data[at++] = Math.floor(value / 2 ** (8 * b)) & 0xff;
  };
  for (const n of rows) {
    const entry = entries.get(n);
    if (!entry) {
      put(0, 1);
      put(0, w1);
      put(n === 0 ? 65535 : 0, w2);
    } else if (entry.kind === XrefEntryKind.Offset) {
      put(1, 1);
      put(entry.offset, w1);
      put(entry.generation, w2);
    } else {
      put(2, 1);
      put(entry.stream, w1);
      put(entry.index, w2);
    }
  }
  const dict = trailerDict(context, Math.max(context.largestObjectNumber, objectNumber) + 1, extra);
  dict.set('Type', PdfName.of('XRef'));
  dict.set('W', new PdfArray(context, [PdfNumber.of(1), PdfNumber.of(w1), PdfNumber.of(w2)]));
  dict.set(
    'Index',
    new PdfArray(
      context,
      index.map(v => PdfNumber.of(v))
    )
  );
  const packed = await deflate(data);
  if (packed) dict.set('Filter', PdfName.of('FlateDecode'));
  return PdfStream.encoded(dict, packed ?? data);
}

function writeTable(
  out: ByteWriter,
  entries: Map<number, Located>,
  numbers: number[],
  full: boolean
): void {
  const rows = full ? [0, ...numbers] : numbers;
  out.ascii('xref\n');
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1) j++;
    out.ascii(`${rows[i]} ${j - i + 1}\n`);
    for (let k = i; k <= j; k++) {
      const entry = entries.get(rows[k]);
      if (entry?.kind === XrefEntryKind.Offset)
        out.ascii(
          `${String(entry.offset).padStart(10, '0')} ${String(entry.generation).padStart(5, '0')} n\r\n`
        );
      else out.ascii(`0000000000 ${rows[k] === 0 ? '65535' : '00000'} f\r\n`);
    }
    i = j + 1;
  }
}

function writeIndirect(
  out: ByteWriter,
  objectNumber: number,
  generation: number,
  object: PdfObject
): void {
  out.ascii(`${objectNumber} ${generation} obj\n`);
  object.write(out);
  out.ascii('\nendobj\n');
}

/** Rewrites the whole document from the trailer's roots. */
export async function writeFull(
  context: PdfContext,
  options: WriteOptions = {},
  encryptor?: ObjectEncryptor
): Promise<Uint8Array> {
  const info = context.trailerInfo;
  const objects = reachableObjects(context, [info.Root, info.Info, info.Encrypt]);
  await compressPending(objects.values());
  const encryptRef = info.Encrypt instanceof PdfRef ? info.Encrypt.objectNumber : -1;
  const keep = new Set<number>();
  for (const root of [info.Root, info.Info, info.Encrypt])
    if (root instanceof PdfRef) keep.add(root.objectNumber);
  const duplicates =
    options.dedupe === false ? new Map<number, number>() : findDuplicates(objects, keep);
  const remap = duplicates.size
    ? (ref: PdfRef) => {
        const target = duplicates.get(ref.objectNumber);
        return target === undefined ? ref : context.ref(target, context.generationOf(target));
      }
    : undefined;
  for (const duplicate of duplicates.keys()) objects.delete(duplicate);
  const packObjects =
    (options.useObjectStreams ?? true) && !options.xrefTable && !encryptor && !info.Encrypt;
  const perStream = Math.min(65_535, Math.max(1, options.objectsPerStream ?? 100));
  const out = new ByteWriter(Math.max(64 * 1024, context.bytes.length + 1024));
  out.remap = remap;
  out.ascii(`%PDF-${options.version ?? '1.7'}\n%`);
  out.bytes(Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  const entries = new Map<number, Located>();
  const packable: number[] = [];
  let written = 0;
  for (const objectNumber of [...objects.keys()].sort((a, b) => a - b)) {
    let object = objects.get(objectNumber)!;
    const generation = context.generationOf(objectNumber);
    if (
      packObjects &&
      !(object instanceof PdfStream) &&
      generation === 0 &&
      objectNumber !== encryptRef
    ) {
      packable.push(objectNumber);
      continue;
    }
    if (encryptor && objectNumber !== encryptRef)
      object = await encryptor.encryptObject(object, objectNumber, generation);
    entries.set(objectNumber, { kind: XrefEntryKind.Offset, offset: out.length, generation });
    writeIndirect(out, objectNumber, generation, object);
    if (++written % YIELD_EVERY === 0) await yieldToEventLoop();
  }
  let nextNumber = context.highestObjectNumber;
  for (const n of objects.keys()) if (n > nextNumber) nextNumber = n;
  nextNumber++;
  for (let i = 0; i < packable.length; i += perStream) {
    const group = packable.slice(i, i + perStream);
    const body = new ByteWriter(16 * 1024);
    body.remap = remap;
    const header: string[] = [];
    group.forEach((objectNumber, index) => {
      header.push(`${objectNumber} ${body.length}`);
      objects.get(objectNumber)!.write(body);
      body.ascii('\n');
      entries.set(objectNumber, { kind: XrefEntryKind.Compressed, stream: nextNumber, index });
    });
    const head = header.join(' ') + '\n';
    const plain = new Uint8Array(head.length + body.length);
    for (let k = 0; k < head.length; k++) plain[k] = head.charCodeAt(k);
    plain.set(body.result(), head.length);
    const dict = new PdfDict(context);
    dict.set('Type', PdfName.of('ObjStm'));
    dict.set('N', PdfNumber.of(group.length));
    dict.set('First', PdfNumber.of(head.length));
    const packed = await deflate(plain);
    if (packed) dict.set('Filter', PdfName.of('FlateDecode'));
    entries.set(nextNumber, { kind: XrefEntryKind.Offset, offset: out.length, generation: 0 });
    writeIndirect(out, nextNumber, 0, PdfStream.encoded(dict, packed ?? plain));
    nextNumber++;
    if (i % (perStream * 20) === 0) await yieldToEventLoop();
  }
  const useTable = options.xrefTable || !(options.useObjectStreams ?? true);
  if (useTable) {
    const xrefAt = out.length;
    const numbers = [...entries.keys()].sort((a, b) => a - b);
    const size = Math.max(nextNumber, (numbers[numbers.length - 1] ?? 0) + 1);
    const filled: number[] = [];
    for (let n = 1; n < size; n++) filled.push(n);
    writeTable(out, entries, filled, true);
    out.ascii('trailer\n');
    trailerDict(context, size).write(out);
    out.ascii(`\nstartxref\n${xrefAt}\n%%EOF\n`);
  } else {
    const xrefNumber = nextNumber;
    const xrefAt = out.length;
    const stream = await xrefStreamBytes(context, entries, xrefNumber, xrefAt, {});
    stream.dict.set('Size', PdfNumber.of(xrefNumber + 1));
    writeIndirect(out, xrefNumber, 0, stream);
    out.ascii(`startxref\n${xrefAt}\n%%EOF\n`);
  }
  return out.result();
}

/** Appends the changed objects and a new index section after the original bytes. */
export async function writeIncremental(
  context: PdfContext,
  input: IncrementalInput,
  encryptor?: ObjectEncryptor
): Promise<Uint8Array> {
  const original = context.bytes;
  await compressPending([...input.changed.values()].filter((o): o is PdfObject => o !== undefined));
  const out = new ByteWriter(original.length + 64 * 1024);
  out.bytes(original);
  const last = original[original.length - 1];
  if (last !== 0x0a && last !== 0x0d) out.ascii('\n');
  const entries = new Map<number, Located>();
  const encryptRef =
    context.trailerInfo.Encrypt instanceof PdfRef ? context.trailerInfo.Encrypt.objectNumber : -1;
  const numbers = [...input.changed.keys()].sort((a, b) => a - b);
  for (const objectNumber of numbers) {
    let object = input.changed.get(objectNumber);
    if (object === undefined) continue;
    const generation = context.generationOf(objectNumber);
    if (encryptor && objectNumber !== encryptRef)
      object = await encryptor.encryptObject(object, objectNumber, generation);
    entries.set(objectNumber, { kind: XrefEntryKind.Offset, offset: out.length, generation });
    input.offsets?.set(objectNumber, out.length);
    writeIndirect(out, objectNumber, generation, object);
  }
  const extra: Record<string, PdfObject> = { Prev: PdfNumber.of(input.previous) };
  if (input.xrefStream) {
    const xrefNumber = context.highestObjectNumber + 1;
    context.largestObjectNumber = xrefNumber;
    const xrefAt = out.length;
    const stream = await xrefStreamBytes(context, entries, xrefNumber, xrefAt, extra, numbers);
    stream.dict.set('Size', PdfNumber.of(xrefNumber + 1));
    writeIndirect(out, xrefNumber, 0, stream);
    out.ascii(`startxref\n${xrefAt}\n%%EOF\n`);
  } else {
    const xrefAt = out.length;
    writeTable(out, entries, numbers, false);
    out.ascii('trailer\n');
    trailerDict(context, context.largestObjectNumber + 1, extra).write(out);
    out.ascii(`\nstartxref\n${xrefAt}\n%%EOF\n`);
  }
  return out.result();
}

export type { IncrementalInput, ObjectEncryptor, WriteOptions } from './types/writer.types';
