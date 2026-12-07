/**
 * A structural fingerprint of a page: its content bytes, boxes, rotation and everything its
 * resources reach. Two pages with the same fingerprint draw the same thing, so their text need
 * not be extracted to know it is equal, which is what makes comparing two long, mostly identical
 * versions fast.
 */
import { contentBytes } from '../content/interpreter';
import type { PdfDocument } from '../document';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import type { PdfPage } from '../page';
import { COMPARE_LIMITS } from '../constants/compare.constants';

const MAX_DEPTH = 40;

/** Two independent 32-bit FNV-1a style hashes, read as sixteen hex digits. */
export class Hasher {
  #a = 0x811c9dc5;
  #b = 0x9747b28c;

  bytes(data: Uint8Array): this {
    let a = this.#a;
    let b = this.#b;
    for (let i = 0; i < data.length; i++) {
      a = Math.imul(a ^ data[i], 0x01000193);
      b = Math.imul(b ^ data[i], 0x5bd1e995) ^ (b >>> 15);
    }
    this.#a = a ^ data.length;
    this.#b = Math.imul(b, 31) + data.length;
    return this;
  }

  text(value: string): this {
    let a = this.#a;
    let b = this.#b;
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      a = Math.imul(a ^ code, 0x01000193);
      b = Math.imul(b ^ code, 0x5bd1e995) ^ (b >>> 15);
    }
    this.#a = a ^ value.length;
    this.#b = Math.imul(b, 31) + value.length;
    return this;
  }

  digest(): string {
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
    return hex(this.#a) + hex(this.#b);
  }
}

class Overflow extends Error {}

/** Fingerprints the pages of one document, hashing each shared object once. */
export class PageFingerprinter {
  readonly #memo = new Map<number, string>();
  readonly #open = new Set<number>();
  #visited = 0;

  constructor(private readonly doc: PdfDocument) {}

  /** The fingerprint, or undefined when the page cannot be read or is too intricate to hash. */
  fingerprint(page: PdfPage): string | undefined {
    try {
      const context = this.doc.context;
      const hasher = new Hasher();
      hasher.bytes(contentBytes(page.node.get('Contents'), o => context.lookup(o)));
      const box = page.getCropBox();
      const media = page.getMediaBox();
      hasher.text(
        [box.x, box.y, box.width, box.height, media.x, media.y, media.width, media.height].join(' ')
      );
      hasher.text(String(page.getRotation().angle));
      this.hash(page.getInheritable('Resources'), hasher, 0);
      return hasher.digest();
    } catch {
      return undefined;
    }
  }

  private hash(object: PdfObject | undefined, hasher: Hasher, depth: number): void {
    if (depth > MAX_DEPTH || ++this.#visited > COMPARE_LIMITS.maxFingerprintObjects) {
      throw new Overflow();
    }
    if (object === undefined) {
      hasher.text('u');
    } else if (object instanceof PdfRef) {
      hasher.text('R').text(this.reference(object, depth));
    } else if (object instanceof PdfName) {
      hasher.text('/').text(object.value);
    } else if (object instanceof PdfNumber) {
      hasher.text('n').text(String(object.value));
    } else if (object instanceof PdfBool) {
      hasher.text(object.value ? 't' : 'f');
    } else if (object instanceof PdfString || object instanceof PdfHexString) {
      hasher.text('s').bytes(object.bytes);
    } else if (object instanceof PdfArray) {
      hasher.text('[').text(String(object.size()));
      for (let i = 0; i < object.size(); i++) this.hash(object.get(i), hasher, depth + 1);
    } else if (object instanceof PdfDict) {
      this.dict(object, hasher, depth);
    } else if (object instanceof PdfStream) {
      this.dict(object.dict, hasher, depth);
      hasher.text('S').bytes(object.plainContents ?? object.contents);
    } else {
      hasher.text('0');
    }
  }

  private dict(dict: PdfDict, hasher: Hasher, depth: number): void {
    const keys = [...dict.rawEntries()].map(([key]) => key).sort();
    hasher.text('<').text(String(keys.length));
    for (const key of keys) {
      if (key === 'Length' || key === 'Parent' || key === 'P') continue;
      hasher.text(key);
      this.hash(dict.get(key), hasher, depth + 1);
    }
  }

  private reference(ref: PdfRef, depth: number): string {
    const known = this.#memo.get(ref.objectNumber);
    if (known !== undefined) return known;
    if (this.#open.has(ref.objectNumber)) return 'cycle';
    this.#open.add(ref.objectNumber);
    try {
      const hasher = new Hasher();
      this.hash(this.doc.context.lookup(ref), hasher, depth + 1);
      const digest = hasher.digest();
      this.#memo.set(ref.objectNumber, digest);
      return digest;
    } finally {
      this.#open.delete(ref.objectNumber);
    }
  }
}

/** The fingerprint of every page (undefined where one could not be computed). */
export function pageFingerprints(doc: PdfDocument): (string | undefined)[] {
  const fingerprinter = new PageFingerprinter(doc);
  const out: (string | undefined)[] = [];
  const count = Math.min(doc.getPageCount(), COMPARE_LIMITS.maxPages);
  for (let i = 0; i < count; i++) out.push(fingerprinter.fingerprint(doc.getPage(i)));
  return out;
}
