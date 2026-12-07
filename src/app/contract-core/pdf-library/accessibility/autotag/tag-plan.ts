/**
 * Tagging is planned first and applied in one step. New objects get a reference while planning
 * and are stored on commit; every change to an existing object is a step that can be undone, so
 * a failure while applying puts the changed entries back and the document is as it was (new
 * objects stay unreferenced and a full save drops them).
 */
import type { PdfContext } from '../../context';
import type { PdfDict, PdfObject, PdfRef } from '../../objects';
import type { Step } from '../../models/accessibility-step.model';
export class TagPlan {
  readonly #objects: [PdfRef, PdfObject][] = [];
  readonly #steps: Step[] = [];

  constructor(readonly context: PdfContext) {}

  /** A reference for an object stored on commit. */
  add(object: PdfObject): PdfRef {
    const ref = this.context.nextRef();
    this.#objects.push([ref, object]);
    return ref;
  }

  /** A reference whose object is given later with {@link fill}. */
  reserve(): PdfRef {
    return this.context.nextRef();
  }

  fill(ref: PdfRef, object: PdfObject): void {
    this.#objects.push([ref, object]);
  }

  set(dict: PdfDict, key: string, value: PdfObject): void {
    let previous: PdfObject | undefined;
    this.#steps.push({
      apply: () => {
        previous = dict.get(key);
        dict.set(key, value);
      },
      undo: () => (previous === undefined ? dict.delete(key) : dict.set(key, previous)),
    });
  }

  delete(dict: PdfDict, key: string): void {
    let previous: PdfObject | undefined;
    this.#steps.push({
      apply: () => {
        previous = dict.get(key);
        dict.delete(key);
      },
      undo: () => {
        if (previous !== undefined) dict.set(key, previous);
      },
    });
  }

  run(apply: () => void, undo: () => void): void {
    this.#steps.push({ apply, undo });
  }

  get steps(): number {
    return this.#steps.length;
  }

  /** Applies the plan; when a step throws, the steps already applied are undone and it rethrows. */
  commit(): void {
    for (const [ref, object] of this.#objects) this.context.assign(ref, object);
    const done: Step[] = [];
    try {
      for (const step of this.#steps) {
        step.apply();
        done.push(step);
      }
    } catch (error) {
      for (const step of done.reverse()) step.undo();
      throw error;
    }
  }
}
