import { PdfDict, PdfName, PdfNumber } from './objects';
import type { PdfSink } from './types/objects.types';

/**
 * A stream: a dictionary and its bytes. A stream read from a file keeps its bytes encoded, as a
 * view into the file (nothing is copied). A stream made here holds its plain bytes and, when
 * `compress` is set, is Flate-compressed when the document is saved.
 */
export class PdfStream {
  #encoded: Uint8Array | null;
  #plain: Uint8Array | null;

  private constructor(
    readonly dict: PdfDict,
    encoded: Uint8Array | null,
    plain: Uint8Array | null,
    readonly compress: boolean
  ) {
    this.#encoded = encoded;
    this.#plain = plain;
  }

  /** A stream whose bytes are already encoded with the filters its dictionary names. */
  static encoded(dict: PdfDict, bytes: Uint8Array): PdfStream {
    return new PdfStream(dict, bytes, null, false);
  }

  /** A stream of plain bytes; with `compress`, Flate-compressed on save. */
  static plain(dict: PdfDict, bytes: Uint8Array, compress: boolean): PdfStream {
    return new PdfStream(dict, compress ? null : bytes, bytes, compress);
  }

  /** The plain bytes this stream was made from; null for a stream read from a file. */
  get plainContents(): Uint8Array | null {
    return this.#plain;
  }

  /** True while the stream still waits to be compressed by the writer. */
  get pendingCompression(): boolean {
    return this.#encoded === null;
  }

  /** The bytes as stored, encoded with the dictionary's filters. Empty while compression is pending. */
  get contents(): Uint8Array {
    return this.#encoded ?? new Uint8Array(0);
  }

  /** Set by the writer once it has compressed a pending stream. */
  setEncoded(bytes: Uint8Array, filterName: PdfName | null): void {
    this.#encoded = bytes;
    if (filterName) this.dict.set('Filter', filterName);
  }

  write(sink: PdfSink): void {
    const bytes = this.contents;
    this.dict.set('Length', PdfNumber.of(bytes.length));
    this.dict.write(sink);
    sink.ascii('\nstream\n');
    sink.bytes(bytes);
    sink.ascii('\nendstream');
  }

  toString(): string {
    return `${this.dict.toString()}\nstream\n...${this.contents.length} bytes...\nendstream`;
  }
}
