import type { Editor } from '../../../../engine/editor';

/** A body reading that stays valid while the editor, its body and its change count are the same. */
export interface BodyCache<T> {
  editor: Editor;
  body: object;
  changes: number;
  value: T;
}
