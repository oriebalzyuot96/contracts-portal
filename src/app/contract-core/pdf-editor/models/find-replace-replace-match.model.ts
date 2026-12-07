import { type TextRange } from './find-replace-text-range.model';
import type { Place } from './find-replace-place.model';

export interface ReplaceMatch extends TextRange {
  readonly place: Place;
}
