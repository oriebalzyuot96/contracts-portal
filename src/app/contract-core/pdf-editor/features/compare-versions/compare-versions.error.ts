import type { CompareFailure } from '../../enums/compare-versions-compare-failure.enum';

/** A comparison that could not be made, with the reason shown to the person. */
export class CompareVersionsError extends Error {
  readonly failure: CompareFailure;

  constructor(failure: CompareFailure) {
    super(failure);
    this.failure = failure;
    this.name = 'CompareVersionsError';
  }
}
