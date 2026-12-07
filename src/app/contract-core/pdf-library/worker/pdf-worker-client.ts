/**
 * Runs whole-file PDF operations off the main thread. Requests go to one shared Web Worker with
 * their buffers transferred (the caller's `Uint8Array` is detached afterwards: pass a copy to
 * keep using it). Where workers are not available (tests, old runtimes) the same code runs inline.
 */
import { PdfOperationKind, PdfOperationResultKind } from '../enums/pdf-operation-kind.enum';
import type { PageInk } from '../tools/page-ink';
import { runPdfOperation, transferablesOf } from './pdf-operations';
import type { PdfOperation, PdfOperationResult, PdfWorkerResponse } from '../types/worker-pdf-operations.types';
import type { Pending } from '../models/worker-pending.model';
export class PdfWorkerClient {
  #worker: Worker | null = null;
  #next = 1;
  readonly #pending = new Map<number, Pending>();

  constructor(private readonly createWorker: (() => Worker) | null = defaultWorkerFactory()) {}

  #ensureWorker(): Worker | null {
    if (this.#worker || !this.createWorker) return this.#worker;
    try {
      this.#worker = this.createWorker();
    } catch {
      return null;
    }
    this.#worker.addEventListener('message', (event: MessageEvent<PdfWorkerResponse>) => {
      const pending = this.#pending.get(event.data.id);
      if (!pending) return;
      this.#pending.delete(event.data.id);
      const { error, result } = event.data;
      if (error) pending.reject(Object.assign(new Error(error.message), { name: error.name }));
      else if (result) pending.resolve(result);
    });
    this.#worker.addEventListener('error', event => {
      for (const pending of this.#pending.values())
        pending.reject(new Error(event.message || 'PDF worker failed'));
      this.#pending.clear();
    });
    return this.#worker;
  }

  run(request: PdfOperation): Promise<PdfOperationResult> {
    const worker = this.#ensureWorker();
    if (!worker) return runPdfOperation(request);
    const id = this.#next++;
    return new Promise<PdfOperationResult>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      worker.postMessage({ id, request }, transferablesOf(request));
    });
  }

  async pageCount(bytes: Uint8Array): Promise<number> {
    const result = await this.run({ op: PdfOperationKind.PageCount, bytes });
    return result.kind === PdfOperationResultKind.Count ? result.count : 0;
  }

  async extract(bytes: Uint8Array, pages: readonly number[]): Promise<Uint8Array> {
    return bytesOf(await this.run({ op: PdfOperationKind.Extract, bytes, pages }));
  }

  async merge(
    files: readonly { bytes: Uint8Array; pages?: readonly number[] }[]
  ): Promise<Uint8Array> {
    return bytesOf(await this.run({ op: PdfOperationKind.Merge, files }));
  }

  /** What the listed pages (0-based) show; the caller's bytes are copied, not detached. */
  async pageInk(bytes: Uint8Array, pages: readonly number[], whole = false): Promise<PageInk[]> {
    const result = await this.run({ op: PdfOperationKind.PageInk, bytes: bytes.slice(), pages, whole });
    if (result.kind !== PdfOperationResultKind.Ink)
      throw new Error(`Expected page ink from the PDF worker, got ${result.kind}`);
    return result.pages;
  }

  terminate(): void {
    this.#worker?.terminate();
    this.#worker = null;
    for (const pending of this.#pending.values())
      pending.reject(new Error('PDF worker terminated'));
    this.#pending.clear();
  }
}

function bytesOf(result: PdfOperationResult): Uint8Array {
  if (result.kind !== PdfOperationResultKind.Bytes)
    throw new Error(`Expected bytes from the PDF worker, got ${result.kind}`);
  return result.bytes;
}

function defaultWorkerFactory(): (() => Worker) | null {
  if (typeof Worker === 'undefined') return null;
  return () => new Worker(new URL('./pdf.worker', import.meta.url), { type: 'module' });
}

let shared: PdfWorkerClient | null = null;

/** One worker client for the whole app, started on first use. */
export function sharedPdfWorker(): PdfWorkerClient {
  shared ??= new PdfWorkerClient();
  return shared;
}
