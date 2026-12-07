/**
 * CMaps: the encodings of composite fonts (codespace ranges, `cidrange`, `cidchar`) and ToUnicode
 * maps (`bfchar`, `bfrange`). Embedded CMap streams are parsed here; of the predefined CMaps only
 * Identity-H and Identity-V are built in.
 */
import type { CidRange, Range } from '../types/content-cmap.types';
import { PdfArray, PdfHexString, PdfName, PdfNumber, PdfString, type PdfObject } from '../objects';
import { glyphNameToUnicode } from './encodings';
import { ContentLexer } from './lexer';

/** Entries kept from one CMap; past this a hostile map is truncated. */
const MAX_ENTRIES = 1_000_000;

export function utf16beToString(bytes: Uint8Array): string {
  if (bytes.length === 1) return String.fromCharCode(bytes[0]);
  let text = '';
  for (let i = 0; i + 1 < bytes.length; i += 2)
    text += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  return text;
}

function codeOf(bytes: Uint8Array): number {
  let code = 0;
  for (let i = 0; i < bytes.length && i < 4; i++) code = code * 256 + bytes[i];
  return code;
}

const stringBytes = (object: PdfObject | undefined): Uint8Array | undefined =>
  object instanceof PdfHexString || object instanceof PdfString ? object.bytes : undefined;

export class CMap {
  readonly codespaces: Range[][] = [[], [], [], []];
  readonly #cidChars = new Map<number, number>();
  readonly #cidRanges: CidRange[] = [];
  readonly #unicode = new Map<number, string>();
  #entries = 0;
  vertical = false;
  name = '';
  parent: CMap | null = null;
  identity = false;
  readonly warnings: string[] = [];

  static identity(vertical: boolean): CMap {
    const map = new CMap();
    map.identity = true;
    map.vertical = vertical;
    map.name = vertical ? 'Identity-V' : 'Identity-H';
    map.addCodespace(new Uint8Array([0, 0]), new Uint8Array([0xff, 0xff]));
    return map;
  }

  /** A predefined CMap by name; null when it is not built in. */
  static predefined(name: string): CMap | null {
    if (name === 'Identity-H') return CMap.identity(false);
    if (name === 'Identity-V') return CMap.identity(true);
    return null;
  }

  static parse(bytes: Uint8Array): CMap {
    const map = new CMap();
    map.#parse(bytes);
    return map;
  }

  get hasCodespace(): boolean {
    return this.codespaces.some(list => list.length > 0) || !!this.parent?.hasCodespace;
  }

  get hasUnicode(): boolean {
    return this.#unicode.size > 0 || !!this.parent?.hasUnicode;
  }

  addCodespace(low: Uint8Array, high: Uint8Array): void {
    const n = Math.min(4, Math.max(1, low.length));
    this.codespaces[n - 1].push({ low: codeOf(low), high: codeOf(high) });
  }

  #room(count: number): boolean {
    if (this.#entries + count > MAX_ENTRIES) {
      if (!this.warnings.length) this.warnings.push(`CMap truncated at ${MAX_ENTRIES} entries`);
      return false;
    }
    this.#entries += count;
    return true;
  }

  /** Reads one character code at `offset`: its value and how many bytes it took. */
  readCode(bytes: Uint8Array, offset: number): { code: number; length: number } {
    const spaces = this.#effectiveCodespaces();
    let code = 0;
    for (let n = 1; n <= 4 && offset + n <= bytes.length; n++) {
      code = code * 256 + bytes[offset + n - 1];
      for (const range of spaces[n - 1])
        if (code >= range.low && code <= range.high) return { code, length: n };
    }
    let fallback = spaces.findIndex(list => list.length > 0) + 1;
    if (fallback <= 0) fallback = 1;
    fallback = Math.min(fallback, bytes.length - offset);
    let value = 0;
    for (let i = 0; i < fallback; i++) value = value * 256 + bytes[offset + i];
    return { code: value, length: Math.max(1, fallback) };
  }

  #effectiveCodespaces(): Range[][] {
    if (this.codespaces.some(list => list.length)) return this.codespaces;
    return this.parent ? this.parent.#effectiveCodespaces() : this.codespaces;
  }

  /** The CID a code selects (Identity maps return the code itself). */
  cid(code: number): number {
    if (this.identity) return code;
    const direct = this.#cidChars.get(code);
    if (direct !== undefined) return direct;
    for (const range of this.#cidRanges)
      if (code >= range.low && code <= range.high) return range.cid + (code - range.low);
    return this.parent ? this.parent.cid(code) : 0;
  }

  /** The text a code maps to in a ToUnicode CMap. */
  unicode(code: number): string | undefined {
    return this.#unicode.get(code) ?? this.parent?.unicode(code);
  }

  #parse(bytes: Uint8Array): void {
    const lexer = new ContentLexer(bytes);
    let operands: PdfObject[] = [];
    for (let guard = 0; guard < 50_000_000; guard++) {
      const token = lexer.token();
      if (token === null) break;
      if (typeof token !== 'string') {
        if (operands.length < 1_000_000) operands.push(token);
        continue;
      }
      switch (token) {
        case 'endcodespacerange':
          for (let i = 0; i + 1 < operands.length; i += 2) {
            const low = stringBytes(operands[i]);
            const high = stringBytes(operands[i + 1]);
            if (low && high) this.addCodespace(low, high);
          }
          break;
        case 'endcidrange':
          for (let i = 0; i + 2 < operands.length; i += 3) {
            const low = stringBytes(operands[i]);
            const high = stringBytes(operands[i + 1]);
            const cid = operands[i + 2];
            if (low && high && cid instanceof PdfNumber && this.#room(1)) {
              this.#cidRanges.push({
                low: codeOf(low),
                high: codeOf(high),
                cid: cid.value,
                bytes: low.length,
              });
            }
          }
          break;
        case 'endcidchar':
          for (let i = 0; i + 1 < operands.length; i += 2) {
            const code = stringBytes(operands[i]);
            const cid = operands[i + 1];
            if (code && cid instanceof PdfNumber && this.#room(1))
              this.#cidChars.set(codeOf(code), cid.value);
          }
          break;
        case 'endbfchar':
          for (let i = 0; i + 1 < operands.length; i += 2) {
            const code = stringBytes(operands[i]);
            const dest = operands[i + 1];
            if (!code || !this.#room(1)) continue;
            const destBytes = stringBytes(dest);
            if (destBytes) this.#unicode.set(codeOf(code), utf16beToString(destBytes));
            else if (dest instanceof PdfName) {
              const text = glyphNameToUnicode(dest.value);
              if (text !== undefined) this.#unicode.set(codeOf(code), text);
            }
          }
          break;
        case 'endbfrange':
          for (let i = 0; i + 2 < operands.length; i += 3)
            this.#bfRange(operands[i], operands[i + 1], operands[i + 2]);
          break;
        case 'usecmap': {
          const name = operands[operands.length - 1];
          if (name instanceof PdfName) this.parent = CMap.predefined(name.value);
          break;
        }
        case 'def': {
          const [key, value] = operands.slice(-2);
          if (key instanceof PdfName && key.value === 'WMode' && value instanceof PdfNumber)
            this.vertical = value.value === 1;
          if (key instanceof PdfName && key.value === 'CMapName' && value instanceof PdfName)
            this.name = value.value;
          break;
        }
      }
      operands = [];
    }
    this.warnings.push(...lexer.warnings.slice(0, 4));
  }

  #bfRange(lowObject: PdfObject, highObject: PdfObject, dest: PdfObject): void {
    const lowBytes = stringBytes(lowObject);
    const highBytes = stringBytes(highObject);
    if (!lowBytes || !highBytes) return;
    const low = codeOf(lowBytes);
    const high = Math.min(codeOf(highBytes), low + 0xffff);
    if (high < low || !this.#room(high - low + 1)) return;
    if (dest instanceof PdfArray) {
      for (let code = low; code <= high && code - low < dest.size(); code++) {
        const item = stringBytes(dest.get(code - low));
        if (item) this.#unicode.set(code, utf16beToString(item));
      }
      return;
    }
    const start = stringBytes(dest);
    if (!start || !start.length) return;
    for (let code = low; code <= high; code++) {
      const bytes = start.slice();
      const offset = code - low;
      if (bytes.length >= 2) {
        const at = bytes.length - 2;
        const unit = ((bytes[at] << 8) | bytes[at + 1]) + offset;
        bytes[at] = (unit >> 8) & 0xff;
        bytes[at + 1] = unit & 0xff;
      } else {
        bytes[0] = (bytes[0] + offset) & 0xff;
      }
      this.#unicode.set(code, utf16beToString(bytes));
    }
  }
}
