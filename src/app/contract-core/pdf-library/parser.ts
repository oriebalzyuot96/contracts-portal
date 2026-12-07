/**
 * Object syntax parser over the file's bytes. It never copies stream data (streams are views into
 * the file) and it bounds nesting, so a hostile file cannot overflow the call stack.
 */
import { PdfLimitError, PdfParseError } from './errors';
import { PDF_LIMITS } from './constants/limits.constants';
import { PdfArray, PdfBool, PdfDict, PdfHexString, PdfName, PdfNull, PdfNumber, PdfRef, PdfStream, PdfString, type PdfObject } from './objects';
import type { ParserHost } from './models/parser-host.model';
import { CHAR_CLASS } from './constants/parser.constants';

const isDigit = (c: number) => c >= 0x30 && c <= 0x39;

/** The position of `needle` in `haystack` at or after `from`, or -1. */
export function indexOfBytes(
  haystack: Uint8Array,
  needle: Uint8Array,
  from = 0,
  to = haystack.length
): number {
  const first = needle[0];
  const last = to - needle.length;
  outer: for (let i = Math.max(0, from); i <= last; i++) {
    if (haystack[i] !== first) continue;
    for (let k = 1; k < needle.length; k++) if (haystack[i + k] !== needle[k]) continue outer;
    return i;
  }
  return -1;
}

/** The last position of `needle` in `haystack` that starts before `before`, or -1. */
export function lastIndexOfBytes(
  haystack: Uint8Array,
  needle: Uint8Array,
  before = haystack.length
): number {
  for (let i = Math.min(before, haystack.length - needle.length); i >= 0; i--) {
    let k = 0;
    while (k < needle.length && haystack[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}

export const ascii = (text: string) => Uint8Array.from(text, c => c.charCodeAt(0));

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/** Name bytes (one per character) as text: UTF-8 when they form valid multi-byte UTF-8, else as they are. */
function decodeNameBytes(text: string): string {
  let high = false;
  for (let i = 0; i < text.length && !high; i++) high = text.charCodeAt(i) >= 0x80;
  if (!high) return text;
  try {
    return UTF8.decode(Uint8Array.from(text, c => c.charCodeAt(0)));
  } catch {
    return text;
  }
}
const ENDSTREAM = ascii('endstream');
const ENDOBJ = ascii('endobj');

export class PdfParser {
  pos: number;

  constructor(
    readonly bytes: Uint8Array,
    readonly host: ParserHost,
    start = 0
  ) {
    this.pos = start;
  }

  get atEnd(): boolean {
    return this.pos >= this.bytes.length;
  }

  skipSpace(): void {
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const c = bytes[this.pos];
      if (CHAR_CLASS[c] === 1) {
        this.pos++;
      } else if (c === 0x25) {
        while (this.pos < bytes.length && bytes[this.pos] !== 0x0a && bytes[this.pos] !== 0x0d)
          this.pos++;
      } else {
        break;
      }
    }
  }

  /** A run of regular characters at the current position, as text. */
  keyword(): string {
    const { bytes } = this;
    const start = this.pos;
    while (this.pos < bytes.length && CHAR_CLASS[bytes[this.pos]] === 0) this.pos++;
    let text = '';
    for (let i = start; i < this.pos && i - start < 64; i++) text += String.fromCharCode(bytes[i]);
    return text;
  }

  /** Reads `keyword` if it is next (after whitespace), leaving the position unchanged otherwise. */
  expectKeyword(word: string): boolean {
    const save = this.pos;
    this.skipSpace();
    if (this.keyword() === word) return true;
    this.pos = save;
    return false;
  }

  /** A non-negative integer at the position, or -1 (position unchanged) when there is none. */
  unsignedInt(): number {
    const { bytes } = this;
    let value = 0;
    const start = this.pos;
    while (this.pos < bytes.length && isDigit(bytes[this.pos]) && this.pos - start < 16)
      value = value * 10 + bytes[this.pos++] - 0x30;
    return this.pos === start ? -1 : value;
  }

  number(): number {
    const { bytes } = this;
    let sign = 1;
    let seenDigit = false;
    let value = 0;
    let scale = 0;
    while (this.pos < bytes.length && (bytes[this.pos] === 0x2d || bytes[this.pos] === 0x2b)) {
      if (bytes[this.pos] === 0x2d) sign = -sign;
      this.pos++;
    }
    while (this.pos < bytes.length) {
      const c = bytes[this.pos];
      if (isDigit(c)) {
        seenDigit = true;
        value = value * 10 + (c - 0x30);
        if (scale) scale *= 10;
      } else if (c === 0x2e && !scale) {
        scale = 1;
      } else if (c === 0x2d && seenDigit) {
        // A stray minus inside a number ("1-2"), which some writers emit; the rest is ignored.
      } else {
        break;
      }
      this.pos++;
    }
    return sign * (scale ? value / scale : value);
  }

  /**
   * Parses one object at the position. Integers followed by `gen R` become references. Unknown
   * keywords parse as null so one bad token does not lose the whole object.
   */
  object(depth = 0): PdfObject {
    if (depth > PDF_LIMITS.maxNesting)
      throw new PdfLimitError(`Objects nested deeper than ${PDF_LIMITS.maxNesting}`);
    this.skipSpace();
    const { bytes } = this;
    if (this.pos >= bytes.length) throw new PdfParseError('Unexpected end of data', this.pos);
    const c = bytes[this.pos];
    switch (c) {
      case 0x5b:
        return this.array(depth);
      case 0x3c:
        return bytes[this.pos + 1] === 0x3c ? this.dictOrStream(depth) : this.hexString();
      case 0x28:
        return this.literalString();
      case 0x2f:
        return this.name();
    }
    if (isDigit(c) || c === 0x2b || c === 0x2d || c === 0x2e) {
      const start = this.pos;
      const value = this.number();
      if (Number.isInteger(value) && value >= 0 && isDigit(c)) {
        const ref = this.tryRef(value);
        if (ref) return ref;
      }
      if (this.pos === start) this.pos++;
      return PdfNumber.of(value);
    }
    const word = this.keyword();
    if (word === 'true') return PdfBool.True;
    if (word === 'false') return PdfBool.False;
    if (!word) this.pos++;
    return PdfNull;
  }

  private tryRef(objectNumber: number): PdfRef | null {
    const save = this.pos;
    const { bytes } = this;
    if (this.pos < bytes.length && CHAR_CLASS[bytes[this.pos]] === 1) {
      this.skipSpace();
      const generation = this.unsignedInt();
      if (generation >= 0 && this.pos < bytes.length && CHAR_CLASS[bytes[this.pos]] === 1) {
        this.skipSpace();
        if (
          bytes[this.pos] === 0x52 &&
          (this.pos + 1 >= bytes.length || CHAR_CLASS[bytes[this.pos + 1]] !== 0)
        ) {
          this.pos++;
          return this.host.ref(objectNumber, generation);
        }
      }
    }
    this.pos = save;
    return null;
  }

  private array(depth: number): PdfArray {
    this.pos++;
    const items: PdfObject[] = [];
    for (;;) {
      this.skipSpace();
      if (this.pos >= this.bytes.length) break;
      const c = this.bytes[this.pos];
      if (c === 0x5d) {
        this.pos++;
        break;
      }
      if (c === 0x3e && this.bytes[this.pos + 1] === 0x3e) break;
      if (this.isObjectEnd()) break;
      items.push(this.object(depth + 1));
    }
    return new PdfArray(this.host, items);
  }

  private isObjectEnd(): boolean {
    const { bytes, pos } = this;
    return (
      bytes[pos] === 0x65 &&
      (indexOfBytes(bytes, ENDOBJ, pos, pos + 6) === pos ||
        indexOfBytes(bytes, ENDSTREAM, pos, pos + 9) === pos)
    );
  }

  private dictOrStream(depth: number): PdfDict | PdfStream {
    this.pos += 2;
    const dict = new PdfDict(this.host);
    for (;;) {
      this.skipSpace();
      if (this.pos >= this.bytes.length) break;
      const c = this.bytes[this.pos];
      if (c === 0x3e && this.bytes[this.pos + 1] === 0x3e) {
        this.pos += 2;
        break;
      }
      if (c !== 0x2f) {
        if (this.isObjectEnd() || c === 0x5d) break;
        this.object(depth + 1);
        continue;
      }
      const key = this.nameText();
      this.skipSpace();
      if (this.pos >= this.bytes.length) break;
      const next = this.bytes[this.pos];
      if (next === 0x3e && this.bytes[this.pos + 1] === 0x3e) {
        dict.set(key, PdfNull);
        continue;
      }
      dict.set(key, this.object(depth + 1));
    }
    const save = this.pos;
    this.skipSpace();
    if (this.keyword() === 'stream') return this.streamBody(dict);
    this.pos = save;
    return dict;
  }

  private streamBody(dict: PdfDict): PdfStream {
    const { bytes } = this;
    if (bytes[this.pos] === 0x0d) this.pos++;
    if (bytes[this.pos] === 0x0a) this.pos++;
    const start = this.pos;
    const declared = this.declaredLength(dict);
    let end = -1;
    if (declared !== undefined && declared >= 0 && start + declared <= bytes.length) {
      let check = start + declared;
      while (check < bytes.length && CHAR_CLASS[bytes[check]] === 1) check++;
      if (indexOfBytes(bytes, ENDSTREAM, check, check + ENDSTREAM.length) === check)
        end = start + declared;
    }
    if (end < 0) {
      const found = indexOfBytes(bytes, ENDSTREAM, start);
      end = found < 0 ? bytes.length : found;
      if (found >= 0) {
        if (bytes[end - 1] === 0x0a) end--;
        if (bytes[end - 1] === 0x0d) end--;
      }
      end = Math.max(start, end);
    }
    this.pos = end;
    this.expectKeyword('endstream');
    return PdfStream.encoded(dict, bytes.subarray(start, end));
  }

  private declaredLength(dict: PdfDict): number | undefined {
    try {
      const length = dict.lookup('Length');
      return length instanceof PdfNumber && Number.isInteger(length.value)
        ? length.value
        : undefined;
    } catch {
      return undefined;
    }
  }

  name(): PdfName {
    return PdfName.of(this.nameText());
  }

  /** The text of the name at the position (after its slash), #xx escapes decoded. */
  nameText(): string {
    const { bytes } = this;
    this.pos++;
    const start = this.pos;
    let plain = true;
    while (this.pos < bytes.length && CHAR_CLASS[bytes[this.pos]] === 0) {
      if (bytes[this.pos] === 0x23) plain = false;
      this.pos++;
    }
    if (plain) {
      let plainText = '';
      for (let i = start; i < this.pos; i++) plainText += String.fromCharCode(bytes[i]);
      return decodeNameBytes(plainText);
    }
    this.pos = start;
    let text = '';
    while (this.pos < bytes.length && CHAR_CLASS[bytes[this.pos]] === 0) {
      const c = bytes[this.pos++];
      if (c === 0x23 && this.pos + 1 < bytes.length) {
        const hex = String.fromCharCode(bytes[this.pos], bytes[this.pos + 1]);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          text += String.fromCharCode(parseInt(hex, 16));
          this.pos += 2;
          continue;
        }
      }
      text += String.fromCharCode(c);
    }
    return decodeNameBytes(text);
  }

  private hexString(): PdfHexString {
    const { bytes } = this;
    this.pos++;
    const out: number[] = [];
    let high = -1;
    while (this.pos < bytes.length) {
      const c = bytes[this.pos++];
      if (c === 0x3e) break;
      const v =
        c >= 0x30 && c <= 0x39
          ? c - 0x30
          : c >= 0x41 && c <= 0x46
            ? c - 55
            : c >= 0x61 && c <= 0x66
              ? c - 87
              : -1;
      if (v < 0) continue;
      if (high < 0) high = v;
      else {
        out.push((high << 4) | v);
        high = -1;
      }
    }
    if (high >= 0) out.push(high << 4);
    return PdfHexString.fromBytes(Uint8Array.from(out));
  }

  private literalString(): PdfString {
    const { bytes } = this;
    this.pos++;
    const out: number[] = [];
    let depth = 1;
    while (this.pos < bytes.length) {
      let c = bytes[this.pos++];
      if (c === 0x28) {
        depth++;
      } else if (c === 0x29) {
        if (--depth === 0) break;
      } else if (c === 0x5c) {
        if (this.pos >= bytes.length) break;
        c = bytes[this.pos++];
        switch (c) {
          case 0x6e:
            out.push(0x0a);
            continue;
          case 0x72:
            out.push(0x0d);
            continue;
          case 0x74:
            out.push(0x09);
            continue;
          case 0x62:
            out.push(0x08);
            continue;
          case 0x66:
            out.push(0x0c);
            continue;
          case 0x0d:
            if (bytes[this.pos] === 0x0a) this.pos++;
            continue;
          case 0x0a:
            continue;
        }
        if (c >= 0x30 && c <= 0x37) {
          let value = c - 0x30;
          for (let k = 0; k < 2 && bytes[this.pos] >= 0x30 && bytes[this.pos] <= 0x37; k++)
            value = value * 8 + bytes[this.pos++] - 0x30;
          out.push(value & 0xff);
          continue;
        }
      } else if (c === 0x0d) {
        if (bytes[this.pos] === 0x0a) this.pos++;
        c = 0x0a;
      }
      out.push(c);
    }
    return PdfString.fromBytes(Uint8Array.from(out));
  }

  /**
   * Reads `n g obj ... endobj` at the position. Returns null when the bytes there are not an
   * object header (so the caller can try its recovery index).
   */
  indirectObject(): { objectNumber: number; generation: number; object: PdfObject } | null {
    this.skipSpace();
    const objectNumber = this.unsignedInt();
    if (objectNumber < 0) return null;
    this.skipSpace();
    const generation = this.unsignedInt();
    if (generation < 0) return null;
    this.skipSpace();
    if (this.keyword() !== 'obj') return null;
    const object = this.object();
    this.expectKeyword('endobj');
    return { objectNumber, generation, object };
  }
}

/** Parses one object of PDF syntax (for tests and tools). */
export function parseObject(host: ParserHost, source: string): PdfObject {
  return new PdfParser(ascii(source), host).object();
}
