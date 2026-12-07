import type { DocumentTokens } from '../types/compare.types';

/** One document's words as the diff saw them: `order[i]` is the token index of diff position `i`. */
export interface DiffView {
  readonly doc: DocumentTokens;
  readonly order: Int32Array;
}
