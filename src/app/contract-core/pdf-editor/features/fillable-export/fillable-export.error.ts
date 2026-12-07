import type { FillableFailure } from '../../enums/fillable-export-fillable-failure.enum';

/** The fillable copy could not be made, with the reason shown to the person. */
export class FillableExportError extends Error {
  readonly failure: FillableFailure;
  /** The editor field that could not be written, when one is to blame. */
  readonly fieldId?: string;

  constructor(failure: FillableFailure, fieldId?: string) {
    super(failure);
    this.failure = failure;
    this.fieldId = fieldId;
    this.name = 'FillableExportError';
  }
}
