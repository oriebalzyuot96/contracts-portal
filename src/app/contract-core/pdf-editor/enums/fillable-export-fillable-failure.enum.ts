/** Why the fillable copy could not be made. */
export enum FillableFailure {
  NoDocument = 'noDocument',
  Signed = 'signed',
  Protected = 'protected',
  /** One field cannot be written as given (its name, value or options). */
  InvalidField = 'invalidField',
  Failed = 'failed',
}
