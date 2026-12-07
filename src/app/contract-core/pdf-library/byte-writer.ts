import type { PdfRef, PdfSink } from './objects';

/** A growable byte buffer that serialized objects are written into. */
export class ByteWriter implements PdfSink {
  #buffer: Uint8Array;
  remap?: (ref: PdfRef) => PdfRef;
  #length = 0;

  constructor(initial = 64 * 1024) {
    this.#buffer = new Uint8Array(initial);
  }

  get length(): number {
    return this.#length;
  }

  #ensure(extra: number): void {
    const needed = this.#length + extra;
    if (needed <= this.#buffer.length) return;
    let size = this.#buffer.length * 2;
    while (size < needed) size *= 2;
    const grown = new Uint8Array(size);
    grown.set(this.#buffer.subarray(0, this.#length));
    this.#buffer = grown;
  }

  ascii(text: string): void {
    this.#ensure(text.length);
    const buffer = this.#buffer;
    let at = this.#length;
    for (let i = 0; i < text.length; i++) buffer[at++] = text.charCodeAt(i) & 0xff;
    this.#length = at;
  }

  bytes(data: Uint8Array): void {
    this.#ensure(data.length);
    this.#buffer.set(data, this.#length);
    this.#length += data.length;
  }

  /** The bytes written, as a view (no copy). */
  result(): Uint8Array {
    return this.#buffer.subarray(0, this.#length);
  }
}

/** Gives the event loop a turn, so long saves and loads do not freeze the page. */
export function yieldToEventLoop(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}
