import type { TextChange } from '../types/compare.types';
import type { PageCounts } from './compare-page-counts.model';

export interface BuiltChanges {
  readonly changes: TextChange[];
  /** Pages with a gap where the other version has words (a deletion leaves no word to count). */
  readonly touchedBefore: Set<number>;
  readonly touchedAfter: Set<number>;
  readonly countsBefore: PageCounts;
  readonly countsAfter: PageCounts;
}
