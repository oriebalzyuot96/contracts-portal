/**
 * Content stream syntax: operands and operators, with inline images (`BI ... ID data EI`) read as
 * one operation. Never throws on damaged input: unknown bytes are skipped, unbalanced brackets
 * closed, and operand stacks and nesting are capped so a hostile stream cannot exhaust memory.
 */
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfString,
  type PdfObject,
  type PdfResolver,
} from '../objects';
import { expandInlineDict, inlineRawLength, looksLikeContent } from './inline-image';
import { DIRECT } from '../constants/content-3.constants';
import type { ContentOp, InlineImage, ParsedContent } from '../types/content-lexer.types';
import { CONTENT_LIMITS } from '../constants/content-4.constants';
import { isDigit } from './syntax';
import { CLASS, WS } from '../constants/content-5.constants';

export { expandInlineDict, inlineRawLength } from './inline-image';
export { DIRECT } from '../constants/content-3.constants';
export { opToString, serializeOps } from './serialize';
export type { ContentOp, InlineImage, ParsedContent } from '../types/content-lexer.types';

export class ContentLexer {
  pos = 0;
  /** Problems met while reading, for the caller's report. */
  readonly warnings: string[] = [];

  constructor(
    readonly bytes: Uint8Array,
    readonly resolver: PdfResolver = DIRECT
  ) {}

  #warn(message: string): void {
    if (this.warnings.length < 32) this.warnings.push(message);
  }

  skipSpace(): void {
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const c = bytes[this.pos];
      if (CLASS[c] === WS) this.pos++;
      else if (c === 0x25) {
        while (this.pos < bytes.length && bytes[this.pos] !== 0x0a && bytes[this.pos] !== 0x0d)
          this.pos++;
      } else break;
    }
  }

  #keyword(): string {
    const { bytes } = this;
    const start = this.pos;
    while (this.pos < bytes.length && CLASS[bytes[this.pos]] === 0) this.pos++;
    let text = '';
    for (let i = start; i < this.pos && i - start < 32; i++) text += String.fromCharCode(bytes[i]);
    return text;
  }

  #number(): number {
    const { bytes } = this;
    let sign = 1;
    let value = 0;
    let scale = 0;
    while (this.pos < bytes.length && (bytes[this.pos] === 0x2d || bytes[this.pos] === 0x2b)) {
      if (bytes[this.pos] === 0x2d) sign = -sign;
      this.pos++;
    }
    let digits = 0;
    while (this.pos < bytes.length) {
      const c = bytes[this.pos];
      if (isDigit(c)) {
        if (digits++ < 40) {
          value = value * 10 + (c - 0x30);
          if (scale) scale *= 10;
        }
      } else if (c === 0x2e && !scale) {
        scale = 1;
      } else if (c === 0x2d && digits) {
        // "1-2": the stray minus and the rest of the token are ignored.
      } else break;
      this.pos++;
    }
    const result = sign * (scale ? value / scale : value);
    return Number.isFinite(result) ? result : 0;
  }

  #nameText(): string {
    const { bytes } = this;
    this.pos++;
    let text = '';
    while (this.pos < bytes.length && CLASS[bytes[this.pos]] === 0) {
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
    return text;
  }

  #hexString(): PdfHexString {
    const { bytes } = this;
    this.pos++;
    let close = bytes.indexOf(0x3e, this.pos);
    if (close < 0) close = bytes.length;
    const out = new Uint8Array((close - this.pos + 1) >> 1);
    let length = 0;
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
        out[length++] = (high << 4) | v;
        high = -1;
      }
    }
    if (high >= 0) out[length++] = high << 4;
    return PdfHexString.fromBytes(length === out.length ? out : out.slice(0, length));
  }

  #literalString(): PdfString {
    const { bytes } = this;
    this.pos++;
    const out: number[] = [];
    let depth = 1;
    while (this.pos < bytes.length) {
      let c = bytes[this.pos++];
      if (c === 0x28) depth++;
      else if (c === 0x29) {
        if (--depth === 0) break;
      } else if (c === 0x5c) {
        if (this.pos >= bytes.length) break;
        c = bytes[this.pos++];
        const simple = { 0x6e: 0x0a, 0x72: 0x0d, 0x74: 0x09, 0x62: 0x08, 0x66: 0x0c } as Record<
          number,
          number
        >;
        if (simple[c] !== undefined) {
          out.push(simple[c]);
          continue;
        }
        if (c === 0x0d) {
          if (bytes[this.pos] === 0x0a) this.pos++;
          continue;
        }
        if (c === 0x0a) continue;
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
   * The next token: an operand object, or a string for an operator keyword, or null at the end.
   * `]`, `>>` and stray delimiters come back as their text so containers can close.
   */
  token(depth = 0): PdfObject | string | null {
    this.skipSpace();
    const { bytes } = this;
    if (this.pos >= bytes.length) return null;
    const c = bytes[this.pos];
    switch (c) {
      case 0x5b:
        this.pos++;
        return this.#array(depth);
      case 0x5d:
        this.pos++;
        return ']';
      case 0x3c:
        if (bytes[this.pos + 1] === 0x3c) {
          this.pos += 2;
          if (depth >= CONTENT_LIMITS.maxOperandNesting) {
            this.#warn('Operand dictionaries nested too deeply; inner levels flattened');
            return new PdfDict(this.resolver);
          }
          return this.#dict(depth);
        }
        return this.#hexString();
      case 0x3e:
        this.pos += bytes[this.pos + 1] === 0x3e ? 2 : 1;
        return '>>';
      case 0x28:
        return this.#literalString();
      case 0x2f:
        return PdfName.of(this.#nameText());
      case 0x7b:
      case 0x7d:
      case 0x29:
        this.pos++;
        return String.fromCharCode(c);
    }
    if (isDigit(c) || c === 0x2b || c === 0x2d || c === 0x2e) {
      const start = this.pos;
      const value = this.#number();
      if (this.pos === start) this.pos++;
      return PdfNumber.of(value);
    }
    const word = this.#keyword();
    if (!word) {
      this.pos++;
      return this.token(depth);
    }
    if (word === 'true') return PdfBool.True;
    if (word === 'false') return PdfBool.False;
    if (word === 'null') return PdfNull;
    return word;
  }

  #array(depth: number): PdfArray {
    const items: PdfObject[] = [];
    if (depth >= CONTENT_LIMITS.maxOperandNesting)
      this.#warn('Operand arrays nested too deeply; inner levels flattened');
    for (;;) {
      const save = this.pos;
      const next =
        depth >= CONTENT_LIMITS.maxOperandNesting && this.bytes[this.#peekPos()] === 0x5b
          ? ((this.pos = this.#peekPos() + 1), '[')
          : this.token(depth + 1);
      if (next === null || next === ']') break;
      if (typeof next === 'string') {
        if (next === '[' || next === '{' || next === '}' || next === ')' || next === '>>') continue;
        // An operator inside an array: the array was never closed.
        this.pos = save;
        break;
      }
      if (items.length < CONTENT_LIMITS.maxOperands * 64) items.push(next);
    }
    return new PdfArray(this.resolver, items);
  }

  #peekPos(): number {
    const save = this.pos;
    this.skipSpace();
    const at = this.pos;
    this.pos = save;
    return at;
  }

  #dict(depth: number): PdfDict {
    const dict = new PdfDict(this.resolver);
    let key: string | null = null;
    for (;;) {
      const save = this.pos;
      const next = this.token(depth + 1);
      if (next === null || next === '>>') break;
      if (typeof next === 'string') {
        if (next === ']' || next === '{' || next === '}' || next === ')') continue;
        this.pos = save;
        break;
      }
      if (key === null) {
        if (next instanceof PdfName) key = next.value;
        continue;
      }
      dict.set(key, next);
      key = null;
    }
    return dict;
  }

  /** Reads an inline image after its `BI`; the position ends after `EI`. */
  inlineImage(): InlineImage {
    const dict = new PdfDict(this.resolver);
    for (;;) {
      const next = this.token(1);
      if (next === null) return { dict, data: new Uint8Array(0) };
      if (typeof next === 'string') {
        if (next === 'ID') break;
        if (next === 'EI') return { dict, data: new Uint8Array(0) };
        continue;
      }
      if (!(next instanceof PdfName)) continue;
      const value = this.token(1);
      if (value === null) return { dict, data: new Uint8Array(0) };
      if (typeof value === 'string') {
        if (value === 'ID') break;
        continue;
      }
      dict.set(next.value, value);
    }
    const { bytes } = this;
    if (CLASS[bytes[this.pos]] === WS) this.pos++;
    const start = this.pos;
    const end = Math.max(start, Math.min(bytes.length, this.#inlineDataEnd(dict, start)));
    const data = bytes.subarray(start, end);
    this.pos = end;
    this.skipSpace();
    if (bytes[this.pos] === 0x45 && bytes[this.pos + 1] === 0x49) this.pos += 2;
    else this.#warn('Inline image without EI');
    return { dict, data };
  }

  #eiAt(at: number): boolean {
    const { bytes } = this;
    let p = at;
    while (p < bytes.length && CLASS[bytes[p]] === WS) p++;
    return (
      bytes[p] === 0x45 &&
      bytes[p + 1] === 0x49 &&
      (p + 2 >= bytes.length || CLASS[bytes[p + 2]] !== 0)
    );
  }

  #inlineDataEnd(rawDict: PdfDict, start: number): number {
    const { bytes } = this;
    const dict = expandInlineDict(rawDict);
    const filter = dict.get('Filter');
    const filters = filter instanceof PdfArray ? filter.asArray() : filter ? [filter] : [];
    const names = filters.map(f => (f instanceof PdfName ? f.value : ''));
    const lengthEntry = dict.get('Length');
    if (
      lengthEntry instanceof PdfNumber &&
      Number.isInteger(lengthEntry.value) &&
      lengthEntry.value >= 0 &&
      start + lengthEntry.value <= bytes.length &&
      this.#eiAt(start + lengthEntry.value)
    ) {
      return start + lengthEntry.value;
    }
    if (names.length === 0) {
      const expected = inlineRawLength(dict);
      if (expected !== null && start + expected <= bytes.length && this.#eiAt(start + expected))
        return start + expected;
    }
    if (names[0] === 'ASCIIHexDecode' || names[0] === 'ASCII85Decode') {
      const marker = names[0] === 'ASCIIHexDecode' ? [0x3e] : [0x7e, 0x3e];
      for (let i = start; i < bytes.length; i++) {
        if (bytes[i] === marker[0] && (marker.length === 1 || bytes[i + 1] === marker[1])) {
          const after = i + marker.length;
          if (this.#eiAt(after)) return after;
        }
        if (
          bytes[i] === 0x45 &&
          bytes[i + 1] === 0x49 &&
          (i === start || CLASS[bytes[i - 1]] === WS) &&
          (i + 2 >= bytes.length || CLASS[bytes[i + 2]] !== 0)
        ) {
          return i > start && CLASS[bytes[i - 1]] === WS ? i - 1 : i;
        }
      }
    }
    return this.#searchEI(start);
  }

  /** The first `EI` between whitespace that is followed by bytes that read as content, not image data. */
  #searchEI(start: number): number {
    const { bytes } = this;
    for (let i = start; i + 1 < bytes.length; i++) {
      if (bytes[i] !== 0x45 || bytes[i + 1] !== 0x49) continue;
      if (i > start && CLASS[bytes[i - 1]] !== WS) continue;
      if (i + 2 < bytes.length && CLASS[bytes[i + 2]] !== WS) continue;
      if (!looksLikeContent(bytes, i + 2)) continue;
      let end = i;
      if (end > start && CLASS[bytes[end - 1]] === WS) end--;
      return end;
    }
    this.#warn('Inline image data runs to the end of the stream');
    return bytes.length;
  }

  /** Every operation of the stream. */
  operations(maxOperations: number = CONTENT_LIMITS.maxOperations): ContentOp[] {
    const ops: ContentOp[] = [];
    let operands: PdfObject[] = [];
    let dropped = false;
    for (;;) {
      const token = this.token();
      if (token === null) break;
      if (typeof token !== 'string') {
        if (operands.length < CONTENT_LIMITS.maxOperands) operands.push(token);
        else if (!dropped) {
          dropped = true;
          this.#warn(`More than ${CONTENT_LIMITS.maxOperands} operands before one operator`);
        }
        continue;
      }
      if (token === ']' || token === '>>' || token === '{' || token === '}' || token === ')')
        continue;
      if (token === 'BI') {
        ops.push({ op: 'BI', operands: [], inline: this.inlineImage() });
      } else {
        ops.push({ op: token, operands });
      }
      operands = [];
      if (ops.length >= maxOperations) {
        this.#warn(`Stopped after ${maxOperations} operators`);
        break;
      }
    }
    return ops;
  }
}

/** Parses a content stream into operations. */
export function parseContent(
  bytes: Uint8Array,
  maxOperations: number = CONTENT_LIMITS.maxOperations
): ParsedContent {
  const lexer = new ContentLexer(bytes);
  const ops = lexer.operations(maxOperations);
  return { ops, warnings: lexer.warnings, truncated: ops.length >= maxOperations };
}
