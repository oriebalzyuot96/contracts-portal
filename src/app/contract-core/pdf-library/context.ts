/**
 * A document's object table: the cross-reference index read from the file (built once), objects
 * parsed on first use and cached, objects added while editing, and the trailer. Lookups are
 * synchronous; the only asynchronous work (decoding cross-reference and object streams) happens
 * once, when the document is opened.
 */
import { PdfLimitError, PdfTypeError } from './errors';
import { PDF_LIMITS } from './constants/limits.constants';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNullObject,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PdfObject,
  type PdfType,
} from './objects';
import { PdfParser } from './parser';
import { type ParserHost } from './models/parser-host.model';
import { latin1Bytes } from './text-encoding';
import type {
  ObjectDecryptor,
  ObjectStreamIndex,
  PdfLiteral,
  TrailerInfo,
  XrefEntry,
} from './types/context.types';
import { XrefEntryKind } from './enums/xref-entry-kind.enum';

const refKey = (objectNumber: number, generation: number) => objectNumber * 65536 + generation;

export class PdfContext implements ParserHost {
  readonly trailerInfo: TrailerInfo = {};
  largestObjectNumber = 0;
  /** The bytes the document was read from (empty for a new document). */
  readonly bytes: Uint8Array;
  /** Repairs made while reading the file, for the caller to report. */
  readonly repairs: string[] = [];
  decryptor: ObjectDecryptor | null = null;

  readonly #xref = new Map<number, XrefEntry>();
  readonly #objects = new Map<number, { generation: number; object: PdfObject }>();
  readonly #refs = new Map<number, PdfRef>();
  readonly #objectStreams = new Map<number, ObjectStreamIndex | null>();
  readonly #resolving = new Set<number>();
  readonly #dirty = new Set<number>();
  #recovered: Map<number, number> | null = null;
  #fullRewriteReason: string | null = null;
  #highestUsed = 0;
  #misplaced = 0;
  /** Bytes of junk before the header; offsets written relative to the header are shifted by it. */
  headerShift = 0;
  #recoveryScan: (() => Map<number, number>) | null = null;

  constructor(bytes: Uint8Array = new Uint8Array(0)) {
    this.bytes = bytes;
  }

  // ---- references ---------------------------------------------------------------------------

  ref(objectNumber: number, generation = 0): PdfRef {
    const key = refKey(objectNumber, generation);
    let ref = this.#refs.get(key);
    if (!ref) {
      ref = new PdfRef(objectNumber, generation);
      this.#refs.set(key, ref);
      this.noteObjectNumber(objectNumber);
    }
    return ref;
  }

  /** Records a number some reference or the trailer's /Size uses, so new objects are numbered above it. */
  noteObjectNumber(objectNumber: number): void {
    if (
      Number.isInteger(objectNumber) &&
      objectNumber <= PDF_LIMITS.maxObjectNumber &&
      objectNumber > this.#highestUsed
    )
      this.#highestUsed = objectNumber;
  }

  /** A fresh reference with nothing assigned yet. */
  /** The highest object number defined or referenced anywhere. */
  get highestObjectNumber(): number {
    return Math.max(this.largestObjectNumber, this.#highestUsed);
  }

  nextRef(): PdfRef {
    this.largestObjectNumber = Math.max(this.largestObjectNumber, this.#highestUsed);
    return this.ref(++this.largestObjectNumber, 0);
  }

  register(object: PdfObject): PdfRef {
    const ref = this.nextRef();
    this.assign(ref, object);
    return ref;
  }

  assign(ref: PdfRef, object: PdfObject): void {
    this.#objects.set(ref.objectNumber, { generation: ref.generationNumber, object });
    this.#dirty.add(ref.objectNumber);
    if (ref.objectNumber > this.largestObjectNumber) this.largestObjectNumber = ref.objectNumber;
  }

  delete(ref: PdfRef): void {
    this.#objects.delete(ref.objectNumber);
    this.#xref.set(ref.objectNumber, { kind: XrefEntryKind.Free });
    this.#dirty.add(ref.objectNumber);
  }

  /** Marks an object of the file as changed, for incremental saves. */
  markDirty(objectNumber: number): void {
    this.#dirty.add(objectNumber);
  }

  /** Object numbers added or changed since the file was read (or since `clearDirty`). */
  dirtyObjects(): ReadonlySet<number> {
    return this.#dirty;
  }

  clearDirty(): void {
    this.#dirty.clear();
  }

  // ---- loading ------------------------------------------------------------------------------

  /** Why this document must be saved in full (content was removed), or null. */
  get fullRewriteReason(): string | null {
    return this.#fullRewriteReason;
  }

  /** Marks the document as needing a full save: an incremental one would keep removed bytes. */
  requireFullRewrite(reason: string): void {
    this.#fullRewriteReason ??= reason;
  }

  setXrefEntry(objectNumber: number, entry: XrefEntry): void {
    if (
      !Number.isInteger(objectNumber) ||
      objectNumber <= 0 ||
      objectNumber > PDF_LIMITS.maxObjectNumber
    )
      return;
    if (
      entry.kind === XrefEntryKind.Offset &&
      (!Number.isInteger(entry.offset) || entry.offset < 0)
    )
      return;
    this.#xref.set(objectNumber, entry);
    if (entry.kind !== XrefEntryKind.Free && objectNumber > this.largestObjectNumber)
      this.largestObjectNumber = objectNumber;
  }

  hasXrefEntry(objectNumber: number): boolean {
    return this.#xref.has(objectNumber);
  }

  xrefEntries(): ReadonlyMap<number, XrefEntry> {
    return this.#xref;
  }

  /** Object streams the index points into, for the loader to decode up front. */
  objectStreamNumbers(): number[] {
    const numbers = new Set<number>();
    for (const entry of this.#xref.values())
      if (entry.kind === XrefEntryKind.Compressed) numbers.add(entry.stream);
    return [...numbers];
  }

  /** Stores the decoded bytes of an object stream (null when it could not be decoded). */
  setObjectStream(
    objectNumber: number,
    data: Uint8Array | null,
    count: number,
    first: number
  ): void {
    if (!Number.isInteger(count) || count < 0 || !Number.isInteger(first) || first < 0) data = null;
    if (!data) {
      this.#objectStreams.set(objectNumber, null);
      return;
    }
    const parser = new PdfParser(data, this, 0);
    const entries: ObjectStreamIndex['entries'] = [];
    for (let i = 0; i < count && i < 1_000_000; i++) {
      parser.skipSpace();
      const num = parser.unsignedInt();
      parser.skipSpace();
      const offset = parser.unsignedInt();
      if (num < 0 || offset < 0) break;
      entries.push({ objectNumber: num, offset: first + offset });
    }
    this.#objectStreams.set(objectNumber, { data, entries });
  }

  /** Called on the first object the index cannot find, to build an index by scanning the file. */
  setRecoveryScan(scan: () => Map<number, number>): void {
    this.#recoveryScan = scan;
  }

  #recoveredOffset(objectNumber: number): number | undefined {
    if (!this.#recovered && this.#recoveryScan) {
      this.#recovered = this.#recoveryScan();
      this.repairs.push('Rebuilt the cross-reference index by scanning the file for objects');
    }
    return this.#recovered?.get(objectNumber);
  }

  #parseAt(offset: number, objectNumber: number): { generation: number; object: PdfObject } | null {
    if (offset < 0 || offset >= this.bytes.length) return null;
    try {
      const parsed = new PdfParser(this.bytes, this, offset).indirectObject();
      if (parsed && parsed.objectNumber === objectNumber)
        return { generation: parsed.generation, object: parsed.object };
    } catch (error) {
      if (error instanceof PdfLimitError) throw error;
    }
    return null;
  }

  #loadOffset(
    objectNumber: number,
    offset: number
  ): { generation: number; object: PdfObject } | null {
    const direct = this.#parseAt(offset, objectNumber);
    if (direct) return direct;
    if (this.headerShift) {
      const shifted = this.#parseAt(offset + this.headerShift, objectNumber);
      if (shifted) return shifted;
    }
    const recovered = this.#recoveredOffset(objectNumber);
    if (recovered !== undefined && recovered !== offset) {
      const found = this.#parseAt(recovered, objectNumber);
      if (found) this.#noteMisplaced();
      return found;
    }
    return null;
  }

  #loadCompressed(
    objectNumber: number,
    streamNumber: number,
    index: number
  ): { generation: number; object: PdfObject } | null {
    const stream = this.#objectStreams.get(streamNumber);
    if (!stream) return null;
    let entry = stream.entries[index];
    if (!entry || entry.objectNumber !== objectNumber)
      entry = stream.entries.find(e => e.objectNumber === objectNumber) ?? entry;
    if (!entry || entry.objectNumber !== objectNumber) return null;
    try {
      const parser = new PdfParser(stream.data, this, entry.offset);
      return { generation: 0, object: parser.object() };
    } catch (error) {
      if (error instanceof PdfLimitError) throw error;
      return null;
    }
  }

  #noteMisplaced(): void {
    this.#misplaced++;
    const message = (n: number) => `${n} object(s) were not at their indexed offsets`;
    const at = this.repairs.indexOf(message(this.#misplaced - 1));
    if (at >= 0) this.repairs[at] = message(this.#misplaced);
    else this.repairs.push(message(this.#misplaced));
  }

  /** The object with this number, parsed on first use; undefined when it is missing or unreadable. */
  getObject(objectNumber: number): PdfObject | undefined {
    const cached = this.#objects.get(objectNumber);
    if (cached) return cached.object;
    if (this.#resolving.has(objectNumber)) return undefined;
    const entry = this.#xref.get(objectNumber);
    if (entry?.kind === XrefEntryKind.Free) return undefined;
    this.#resolving.add(objectNumber);
    try {
      let loaded: { generation: number; object: PdfObject } | null = null;
      if (entry?.kind === XrefEntryKind.Offset)
        loaded = this.#loadOffset(objectNumber, entry.offset);
      else if (entry?.kind === XrefEntryKind.Compressed)
        loaded = this.#loadCompressed(objectNumber, entry.stream, entry.index);
      else if (!entry) {
        const offset =
          this.bytes.length && this.#recovered ? this.#recoveredOffset(objectNumber) : undefined;
        if (offset !== undefined) loaded = this.#parseAt(offset, objectNumber);
      }
      if (!loaded) return undefined;
      let object = loaded.object;
      if (this.decryptor && entry?.kind !== XrefEntryKind.Compressed)
        object = this.decryptor.decryptObject(object, objectNumber, loaded.generation);
      this.#objects.set(objectNumber, { generation: loaded.generation, object });
      return object;
    } finally {
      this.#resolving.delete(objectNumber);
    }
  }

  /**
   * The object as the file has it, parsed afresh (not the cached, possibly edited copy); used to
   * find what changed for an incremental save.
   */
  parseOriginal(objectNumber: number): PdfObject | undefined {
    const entry = this.#xref.get(objectNumber);
    let loaded: { generation: number; object: PdfObject } | null = null;
    if (entry?.kind === XrefEntryKind.Offset)
      loaded =
        this.#parseAt(entry.offset, objectNumber) ?? this.#loadOffset(objectNumber, entry.offset);
    else if (entry?.kind === XrefEntryKind.Compressed)
      loaded = this.#loadCompressed(objectNumber, entry.stream, entry.index);
    if (!loaded) return undefined;
    return this.decryptor && entry?.kind !== XrefEntryKind.Compressed
      ? this.decryptor.decryptObject(loaded.object, objectNumber, loaded.generation)
      : loaded.object;
  }

  /** Numbers of objects parsed from the file so far. */
  loadedObjectNumbers(): number[] {
    return [...this.#objects.keys()].filter(n => this.#xref.has(n));
  }

  /** The generation an object is stored under. */
  generationOf(objectNumber: number): number {
    return this.#objects.get(objectNumber)?.generation ?? 0;
  }

  /** Whether an object has been parsed or added (as opposed to only indexed). */
  isLoaded(objectNumber: number): boolean {
    return this.#objects.has(objectNumber);
  }

  // ---- lookup -------------------------------------------------------------------------------

  /** The object behind a reference (other objects come back as they are). */
  lookup(object: PdfObject | undefined): PdfObject | undefined;
  lookup<T extends PdfObject>(object: PdfObject | undefined, ...types: PdfType<T>[]): T;
  lookup<T extends PdfObject>(
    object: PdfObject | undefined,
    ...types: PdfType<T>[]
  ): PdfObject | undefined {
    let value = object;
    for (let hops = 0; value instanceof PdfRef; hops++) {
      if (hops >= PDF_LIMITS.maxRefChain) {
        value = undefined;
        break;
      }
      value = this.getObject(value.objectNumber);
    }
    if (!types.length) return value;
    if (value !== undefined && types.some(type => value instanceof type)) return value;
    throw new PdfTypeError(
      types.map(type => (type as unknown as { name: string }).name).join(' or '),
      value?.constructor.name ?? 'nothing'
    );
  }

  /** Like `lookup`, but undefined (instead of an error) when missing, null or of another type. */
  lookupMaybe<T extends PdfObject>(
    object: PdfObject | undefined,
    ...types: PdfType<T>[]
  ): T | undefined {
    const value = this.lookup(object);
    if (
      value === undefined ||
      (value instanceof PdfNullObject && !types.includes(PdfNullObject as unknown as PdfType<T>))
    )
      return undefined;
    return types.some(type => value instanceof type) ? (value as T) : undefined;
  }

  /** Every object of the document with its reference, parsing everything that was not read yet. */
  enumerateIndirectObjects(): [PdfRef, PdfObject][] {
    const numbers = new Set<number>([...this.#xref.keys(), ...this.#objects.keys()]);
    const out: [PdfRef, PdfObject][] = [];
    for (const objectNumber of [...numbers].sort((a, b) => a - b)) {
      const object = this.getObject(objectNumber);
      if (object !== undefined)
        out.push([this.ref(objectNumber, this.generationOf(objectNumber)), object]);
    }
    return out;
  }

  // ---- building -----------------------------------------------------------------------------

  /** PDF objects from a JavaScript value: strings become names, arrays arrays, plain objects dictionaries. */
  obj(literal: readonly PdfLiteral[]): PdfArray;
  obj(literal: { readonly [key: string]: PdfLiteral }): PdfDict;
  obj(literal: PdfLiteral): PdfObject;
  obj(literal: PdfLiteral): PdfObject {
    if (literal === null || literal === undefined) return PdfNull;
    if (typeof literal === 'string') return PdfName.of(literal);
    if (typeof literal === 'number') return PdfNumber.of(literal);
    if (typeof literal === 'boolean') return PdfBool.of(literal);
    if (Array.isArray(literal))
      return new PdfArray(
        this,
        (literal as readonly PdfLiteral[]).map(item => this.obj(item))
      );
    if (isPdfObject(literal)) return literal;
    const dict = new PdfDict(this);
    for (const key of Object.keys(literal)) {
      const value = (literal as { readonly [key: string]: PdfLiteral })[key];
      if (value !== undefined) dict.set(key, this.obj(value));
    }
    return dict;
  }

  /** A stream stored as given, without compression. */
  stream(
    contents: Uint8Array | string,
    dict: { readonly [key: string]: PdfLiteral } = {}
  ): PdfStream {
    const bytes = typeof contents === 'string' ? latin1Bytes(contents) : contents;
    return PdfStream.plain(this.obj(dict), bytes, false);
  }

  /** A stream compressed with Flate when the document is saved. */
  flateStream(
    contents: Uint8Array | string,
    dict: { readonly [key: string]: PdfLiteral } = {}
  ): PdfStream {
    const bytes = typeof contents === 'string' ? latin1Bytes(contents) : contents;
    return PdfStream.plain(this.obj(dict), bytes, true);
  }
}

function isPdfObject(value: unknown): value is PdfObject {
  return (
    value instanceof PdfName ||
    value instanceof PdfNumber ||
    value instanceof PdfArray ||
    value instanceof PdfDict ||
    value instanceof PdfStream ||
    value instanceof PdfRef ||
    value instanceof PdfBool ||
    value instanceof PdfNullObject ||
    (typeof value === 'object' &&
      value !== null &&
      'bytes' in value &&
      'write' in value &&
      'decodeText' in value)
  );
}

export type { ObjectDecryptor, PdfLiteral, TrailerInfo, XrefEntry } from './types/context.types';
