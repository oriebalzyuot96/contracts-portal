import type { TocEntry } from '../types/page-numbering.types';

export interface TocEdit {
  readonly entries: readonly TocEntry[];
  /** The index of the entry the edit leaves selected. */
  readonly index: number;
}
