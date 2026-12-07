/**
 * Deep copy of objects from one document into another. Each source object is copied once per
 * target document (the memo outlives a single call), so pages that share fonts and images keep
 * sharing one copy. Links to pages that are not being copied (an annotation's /P, a link's
 * destination, a page's /Parent) are cut instead of followed, so copying one annotated page
 * never drags the rest of the source document along.
 */
import type { PdfContext } from './context';
import { PdfLimitError } from './errors';
import { PDF_LIMITS } from './constants/limits.constants';
import { PdfArray, PdfDict, PdfNull, PdfRef, PdfStream, type PdfObject } from './objects';

export class ObjectCopier {
  #copied = 0;
  readonly #queue: [PdfRef, PdfObject][] = [];

  constructor(
    private readonly source: PdfContext,
    private readonly target: PdfContext,
    /** Source object number to target reference, shared by every copy into this target. */
    private readonly memo: Map<number, PdfRef>
  ) {}

  /**
   * Copies a page dictionary. `inherited` holds attributes the page takes from its tree, which a
   * copied page must carry itself. `pageRefs` maps source pages being copied to their new refs.
   */
  copyPage(
    page: PdfDict,
    inherited: Map<string, PdfObject>,
    pageRefs: Map<number, PdfRef>
  ): PdfDict {
    for (const [sourceNumber, ref] of pageRefs) this.memo.set(sourceNumber, ref);
    const copy = new PdfDict(this.target);
    for (const [key, value] of page.rawEntries()) {
      if (key === 'Parent' || key === 'B' || key === 'StructParents') continue;
      copy.set(key, this.#copy(value, 0));
    }
    for (const [key, value] of inherited) if (!copy.has(key)) copy.set(key, this.#copy(value, 0));
    this.#drain();
    return copy;
  }

  copy(object: PdfObject): PdfObject {
    const copy = this.#copy(object, 0);
    this.#drain();
    return copy;
  }

  /** Copies queued objects one by one, so long reference chains never deepen the call stack. */
  #drain(): void {
    for (let next = this.#queue.pop(); next; next = this.#queue.pop())
      this.target.assign(next[0], this.#copy(next[1], 0));
  }

  #copy(object: PdfObject, depth: number): PdfObject {
    if (depth > PDF_LIMITS.maxNesting) throw new PdfLimitError('Objects nested too deep to copy');
    if (object instanceof PdfRef) return this.#copyRef(object);
    if (object instanceof PdfArray) {
      const array = new PdfArray(this.target);
      for (let i = 0; i < object.size(); i++) array.push(this.#copy(object.get(i)!, depth + 1));
      return array;
    }
    if (object instanceof PdfDict) return this.#copyDict(object, depth);
    if (object instanceof PdfStream) {
      const dict = this.#copyDict(object.dict, depth);
      return object.plainContents && object.pendingCompression
        ? PdfStream.plain(dict, object.plainContents, true)
        : PdfStream.encoded(dict, object.contents);
    }
    return object;
  }

  #copyDict(dict: PdfDict, depth: number): PdfDict {
    const copy = new PdfDict(this.target);
    for (const [key, value] of dict.rawEntries()) copy.set(key, this.#copy(value, depth + 1));
    return copy;
  }

  #copyRef(ref: PdfRef): PdfObject {
    const known = this.memo.get(ref.objectNumber);
    if (known) return known;
    const object = this.source.getObject(ref.objectNumber);
    if (object === undefined) return PdfNull;
    if (object instanceof PdfDict) {
      const type = object.name('Type');
      if (type === 'Page' || type === 'Pages') return PdfNull;
    }
    if (++this.#copied > PDF_LIMITS.maxCopiedObjects)
      throw new PdfLimitError('Too many objects to copy');
    const target = this.target.nextRef();
    this.memo.set(ref.objectNumber, target);
    this.#queue.push([target, object]);
    return target;
  }
}
