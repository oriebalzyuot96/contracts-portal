/**
 * A redaction is planned first and applied in one step: every change to an existing object is
 * queued, new objects get a reference but are only stored on commit. When planning throws, the
 * document is left exactly as it was.
 */
import type { PdfContext } from '../context';
import { PdfDict, PdfStream, type PdfObject, type PdfRef } from '../objects';

export class PdfRedactionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PdfRedactionError';
  }
}

export class RedactionPlan {
  readonly #changes: (() => void)[] = [];
  readonly #objects: [PdfRef, PdfObject][] = [];

  constructor(readonly context: PdfContext) {}

  /** A reference for an object stored on commit. */
  add(object: PdfObject): PdfRef {
    const ref = this.context.nextRef();
    this.#objects.push([ref, object]);
    return ref;
  }

  /** Reserves a reference whose object is filled in later with {@link fill}. */
  reserve(): PdfRef {
    return this.context.nextRef();
  }

  fill(ref: PdfRef, object: PdfObject): void {
    this.#objects.push([ref, object]);
  }

  /** Sets a key of an existing dictionary on commit. */
  set(dict: PdfDict, key: string, value: PdfObject, owner?: PdfRef): void {
    this.#changes.push(() => {
      dict.set(key, value);
      if (owner) this.context.markDirty(owner.objectNumber);
    });
  }

  delete(dict: PdfDict, key: string, owner?: PdfRef): void {
    this.#changes.push(() => {
      dict.delete(key);
      if (owner) this.context.markDirty(owner.objectNumber);
    });
  }

  run(change: () => void): void {
    this.#changes.push(change);
  }

  commit(): void {
    for (const [ref, object] of this.#objects) this.context.assign(ref, object);
    for (const change of this.#changes) change();
  }
}

/** A shallow copy of a dictionary (an empty one when there is none). */
export function cloneDict(context: PdfContext, source: PdfDict | undefined): PdfDict {
  const dict = new PdfDict(context);
  if (source) for (const [key, value] of source.rawEntries()) dict.set(key, value);
  return dict;
}

/** A stream's dictionary without its filters and length, for re-storing its plain bytes. */
export function plainDict(context: PdfContext, stream: PdfStream): PdfDict {
  const dict = cloneDict(context, stream.dict);
  for (const key of ['Filter', 'DecodeParms', 'DP', 'Length']) dict.delete(key);
  return dict;
}
