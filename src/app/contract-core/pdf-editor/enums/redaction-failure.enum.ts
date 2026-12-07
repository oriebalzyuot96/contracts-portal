/** Why a redaction was not applied. */
export enum RedactionFailure {
  NoDocument = 'noDocument',
  Unreadable = 'unreadable',
  NotVerified = 'notVerified',
  NotSaved = 'notSaved',
}
