/**
 * The PDF object model. Dictionaries keep their entries in a `Map` keyed by the name's text, so
 * keys such as `__proto__` read from a hostile file are ordinary entries, never object properties.
 * Arrays and dictionaries remember the document they belong to, so `lookup` can follow references.
 */
import { PdfTypeError } from './errors';
import type { PdfObject, PdfResolver, PdfSink, PdfType } from './types/objects.types';
import { serialize } from './serialize';
import { decodeTextString, encodeTextString, latin1, latin1Bytes, utf16be } from './text-encoding';

const NAME_REGULAR = (() => {
  const table = new Uint8Array(256);
  for (let c = 0x21; c <= 0x7e; c++) table[c] = 1;
  for (const c of '()<>[]{}/%#') table[c.charCodeAt(0)] = 0;
  return table;
})();

const nameSyntaxCache = new Map<string, string>();

/** A name's text as PDF syntax: a slash, then the text with irregular characters as #xx. */
export function nameSyntax(value: string): string {
  const cached = nameSyntaxCache.get(value);
  if (cached !== undefined) return cached;
  let regular = true;
  let wide = false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code > 0xff) wide = true;
    if (code > 0xff || NAME_REGULAR[code] !== 1) regular = false;
  }
  let out = '/' + value;
  if (!regular) {
    const bytes = wide ? new TextEncoder().encode(value) : latin1Bytes(value);
    out = '/';
    for (const code of bytes) {
      out += NAME_REGULAR[code]
        ? String.fromCharCode(code)
        : '#' + code.toString(16).padStart(2, '0').toUpperCase();
    }
  }
  if (nameSyntaxCache.size < 4096) nameSyntaxCache.set(value, out);
  return out;
}

export class PdfName {
  static readonly #common = new Map<string, PdfName>();

  private constructor(readonly value: string) {}

  /** The name with this text (without the leading slash). */
  static of(value: string): PdfName {
    const cached = PdfName.#common.get(value);
    if (cached) return cached;
    const name = new PdfName(value);
    if (value.length <= 32 && PdfName.#common.size < 4096) PdfName.#common.set(value, name);
    return name;
  }

  decodeText(): string {
    return this.value;
  }

  asString(): string {
    return `/${this.value}`;
  }

  equals(other: PdfObject | undefined): boolean {
    return other instanceof PdfName && other.value === this.value;
  }

  write(sink: PdfSink): void {
    sink.ascii(nameSyntax(this.value));
  }

  toString(): string {
    return serialize(this);
  }
}

/** A number as PDF syntax: integers as they are, reals with at most six decimals and no exponent. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  const fixed = value.toFixed(6);
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  return trimmed === '-0' ? '0' : trimmed;
}

export class PdfNumber {
  private constructor(
    readonly value: number,
    /** Minimum written width (padded with spaces), so a placeholder can be overwritten in place. */
    readonly width = 0
  ) {}

  static of(value: number): PdfNumber {
    return new PdfNumber(value);
  }

  /** A number written at least `width` characters wide, for values patched in after saving (/ByteRange). */
  static reserved(width: number, value = 0): PdfNumber {
    return new PdfNumber(value, width);
  }

  asNumber(): number {
    return this.value;
  }

  write(sink: PdfSink): void {
    sink.ascii(this.toString());
  }

  toString(): string {
    return formatNumber(this.value).padEnd(this.width, ' ');
  }
}

export class PdfBool {
  static readonly True = new PdfBool(true);
  static readonly False = new PdfBool(false);

  private constructor(readonly value: boolean) {}

  static of(value: boolean): PdfBool {
    return value ? PdfBool.True : PdfBool.False;
  }

  asBoolean(): boolean {
    return this.value;
  }

  write(sink: PdfSink): void {
    sink.ascii(this.value ? 'true' : 'false');
  }

  toString(): string {
    return this.value ? 'true' : 'false';
  }
}

export class PdfNullObject {
  static readonly instance = new PdfNullObject();

  private constructor() {}

  write(sink: PdfSink): void {
    sink.ascii('null');
  }

  toString(): string {
    return 'null';
  }
}

/** The PDF null object. */
export const PdfNull = PdfNullObject.instance;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Shared behaviour of literal `( )` and hexadecimal `< >` strings: both hold bytes. */
abstract class PdfStringBase {
  protected constructor(readonly bytes: Uint8Array) {}

  asBytes(): Uint8Array {
    return this.bytes;
  }

  /** The text, read as a PDF text string (UTF-16BE or UTF-8 with a byte order mark, else PDFDocEncoding). */
  decodeText(): string {
    return decodeTextString(this.bytes);
  }

  /** The bytes, one character per byte. */
  asString(): string {
    return latin1(this.bytes);
  }

  /** The date in a `D:YYYYMMDDHHmmSSOHH'mm` string, or undefined when it is not one. */
  decodeDate(): Date | undefined {
    const match =
      /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/.exec(
        this.decodeText()
      );
    if (!match) return undefined;
    const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00', sign, oh = '00', om = '00'] =
      match;
    const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
    const offset = (+oh * 60 + +om) * 60_000 * (sign === '-' ? -1 : sign === '+' ? 1 : 0);
    return new Date(utc - offset);
  }

  abstract write(sink: PdfSink): void;

  toString(): string {
    return serialize(this as unknown as PdfObject);
  }
}

export class PdfString extends PdfStringBase {
  private constructor(bytes: Uint8Array) {
    super(bytes);
  }

  /** A literal string of these bytes. */
  static fromBytes(bytes: Uint8Array): PdfString {
    return new PdfString(bytes);
  }

  /** A literal string of text: PDFDocEncoding when it fits, else UTF-16BE. */
  static of(text: string): PdfString {
    return new PdfString(encodeTextString(text));
  }

  static fromText(text: string): PdfString {
    return PdfString.of(text);
  }

  /** A date as `D:YYYYMMDDHHmmSSZ` in UTC. */
  static fromDate(date: Date): PdfString {
    const text =
      `D:${String(date.getUTCFullYear()).padStart(4, '0')}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
      `${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`;
    return new PdfString(latin1Bytes(text));
  }

  write(sink: PdfSink): void {
    let plain = true;
    for (const byte of this.bytes) {
      if (byte === 0x28 || byte === 0x29 || byte === 0x5c || byte === 0x0d) {
        plain = false;
        break;
      }
    }
    sink.ascii('(');
    if (plain) {
      sink.bytes(this.bytes);
    } else {
      const escaped: number[] = [];
      for (const byte of this.bytes) {
        if (byte === 0x28 || byte === 0x29 || byte === 0x5c) escaped.push(0x5c, byte);
        else if (byte === 0x0d) escaped.push(0x5c, 0x72);
        else escaped.push(byte);
      }
      sink.bytes(Uint8Array.from(escaped));
    }
    sink.ascii(')');
  }
}

const HEX = '0123456789ABCDEF';

export class PdfHexString extends PdfStringBase {
  private constructor(bytes: Uint8Array) {
    super(bytes);
  }

  static fromBytes(bytes: Uint8Array): PdfHexString {
    return new PdfHexString(bytes);
  }

  /** A hex string from hex digits (an odd last digit is followed by 0, as the format says). */
  static of(hex: string): PdfHexString {
    const digits = hex.replace(/[^0-9a-fA-F]/g, '');
    const bytes = new Uint8Array(Math.ceil(digits.length / 2));
    for (let i = 0; i < bytes.length; i++)
      bytes[i] = parseInt((digits.substr(i * 2, 2) + '0').slice(0, 2), 16);
    return new PdfHexString(bytes);
  }

  /** Text as UTF-16BE with a byte order mark, which any reader takes as Unicode. */
  static fromText(text: string): PdfHexString {
    return new PdfHexString(utf16be(text));
  }

  asHex(): string {
    let out = '';
    for (const byte of this.bytes) out += HEX[byte >> 4] + HEX[byte & 15];
    return out;
  }

  write(sink: PdfSink): void {
    sink.ascii(`<${this.asHex()}>`);
  }
}

export class PdfRef {
  constructor(
    readonly objectNumber: number,
    readonly generationNumber: number
  ) {}

  get tag(): string {
    return `${this.objectNumber} ${this.generationNumber} R`;
  }

  write(sink: PdfSink): void {
    sink.ascii(sink.remap ? sink.remap(this).tag : this.tag);
  }

  toString(): string {
    return this.tag;
  }
}

function typeName(object: PdfObject | undefined): string {
  return object === undefined ? 'nothing' : object.constructor.name;
}

function checkType<T extends PdfObject>(
  object: PdfObject | undefined,
  types: readonly PdfType<T>[]
): T {
  if (object !== undefined && types.some(type => object instanceof type)) return object as T;
  throw new PdfTypeError(
    types.map(type => (type as unknown as { name: string }).name).join(' or '),
    typeName(object)
  );
}

function matches<T extends PdfObject>(
  object: PdfObject | undefined,
  types: readonly PdfType<T>[]
): object is T {
  return object !== undefined && types.some(type => object instanceof type);
}

export class PdfArray {
  readonly #items: PdfObject[];

  constructor(
    readonly resolver: PdfResolver,
    items: PdfObject[] = []
  ) {
    this.#items = items;
  }

  size(): number {
    return this.#items.length;
  }

  get(index: number): PdfObject | undefined {
    return this.#items[index];
  }

  set(index: number, value: PdfObject): void {
    this.#items[index] = value;
  }

  push(value: PdfObject): void {
    this.#items.push(value);
  }

  insert(index: number, value: PdfObject): void {
    this.#items.splice(index, 0, value);
  }

  remove(index: number): void {
    this.#items.splice(index, 1);
  }

  indexOf(value: PdfObject): number | undefined {
    const index = this.#items.indexOf(value);
    return index < 0 ? undefined : index;
  }

  /** The items; a copy, so changing it leaves the array as it is. */
  asArray(): PdfObject[] {
    return this.#items.slice();
  }

  /** The items as numbers (references followed); NaN where an item is not a number. */
  asNumbers(): number[] {
    return this.#items.map(item => {
      const value = this.resolver.lookup(item);
      return value instanceof PdfNumber ? value.value : NaN;
    });
  }

  /** The item, references followed; throws when a type is given and it does not match. */
  lookup(index: number): PdfObject | undefined;
  lookup<T extends PdfObject>(index: number, ...types: PdfType<T>[]): T;
  lookup<T extends PdfObject>(index: number, ...types: PdfType<T>[]): PdfObject | undefined {
    const value = this.resolver.lookup(this.#items[index]);
    return types.length ? checkType(value, types) : value;
  }

  /** The item, references followed, or undefined when missing or of another type. */
  lookupMaybe<T extends PdfObject>(index: number, ...types: PdfType<T>[]): T | undefined {
    const value = this.resolver.lookup(this.#items[index]);
    return matches(value, types) ? value : undefined;
  }

  write(sink: PdfSink): void {
    sink.ascii('[');
    this.#items.forEach((item, i) => {
      if (i) sink.ascii(' ');
      item.write(sink);
    });
    sink.ascii(']');
  }

  toString(): string {
    return serialize(this);
  }
}

type Key = PdfName | string;
const keyText = (key: Key) => (typeof key === 'string' ? key : key.value);

export class PdfDict {
  readonly #entries = new Map<string, PdfObject>();

  constructor(readonly resolver: PdfResolver) {}

  get(key: Key): PdfObject | undefined {
    return this.#entries.get(keyText(key));
  }

  set(key: Key, value: PdfObject): void {
    this.#entries.set(keyText(key), value);
  }

  has(key: Key): boolean {
    return this.#entries.has(keyText(key));
  }

  delete(key: Key): boolean {
    return this.#entries.delete(keyText(key));
  }

  get size(): number {
    return this.#entries.size;
  }

  keys(): PdfName[] {
    return [...this.#entries.keys()].map(key => PdfName.of(key));
  }

  entries(): [PdfName, PdfObject][] {
    return [...this.#entries].map(([key, value]) => [PdfName.of(key), value]);
  }

  /** Entries keyed by their text, for walking without making names. */
  rawEntries(): IterableIterator<[string, PdfObject]> {
    return this.#entries.entries();
  }

  /** The value, references followed; throws when a type is given and it does not match. */
  lookup(key: Key): PdfObject | undefined;
  lookup<T extends PdfObject>(key: Key, ...types: PdfType<T>[]): T;
  lookup<T extends PdfObject>(key: Key, ...types: PdfType<T>[]): PdfObject | undefined {
    const value = this.resolver.lookup(this.#entries.get(keyText(key)));
    return types.length ? checkType(value, types) : value;
  }

  /** The value, references followed, or undefined when missing or of another type. */
  lookupMaybe<T extends PdfObject>(key: Key, ...types: PdfType<T>[]): T | undefined {
    const value = this.resolver.lookup(this.#entries.get(keyText(key)));
    return matches(value, types) ? value : undefined;
  }

  /** The value as a number, references followed. */
  number(key: Key): number | undefined {
    return this.lookupMaybe(key, PdfNumber)?.value;
  }

  /** The value as a name's text, references followed. */
  name(key: Key): string | undefined {
    return this.lookupMaybe(key, PdfName)?.value;
  }

  /** A key not used yet: `prefix1`, `prefix2`, ... */
  uniqueKey(prefix: string): PdfName {
    for (let n = 1; ; n++) {
      if (!this.#entries.has(`${prefix}${n}`)) return PdfName.of(`${prefix}${n}`);
    }
  }

  write(sink: PdfSink): void {
    sink.ascii('<<\n');
    for (const [key, value] of this.#entries) {
      sink.ascii(nameSyntax(key));
      sink.ascii(' ');
      value.write(sink);
      sink.ascii('\n');
    }
    sink.ascii('>>');
  }

  toString(): string {
    return serialize(this);
  }
}

export type { PdfObject, PdfResolver, PdfSink, PdfType } from './types/objects.types';
export { PdfStream } from './pdf-stream';
export { serialize } from './serialize';
