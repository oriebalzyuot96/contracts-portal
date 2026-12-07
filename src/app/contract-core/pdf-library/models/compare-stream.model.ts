import { type DiffView } from './compare-diff-view.model';

export interface Stream {
  readonly view: DiffView;
  readonly words: Int32Array;
  readonly lines: Int32Array;
  /** First diff position of each line, plus a final entry equal to the word count. */
  readonly lineStarts: Int32Array;
}
