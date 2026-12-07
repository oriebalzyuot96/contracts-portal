/** Why two versions could not be compared. */
export enum CompareFailure {
  NotPdf = 'notPdf',
  TooLarge = 'tooLarge',
  Protected = 'protected',
  TooLong = 'tooLong',
  Unreadable = 'unreadable',
  NoDocument = 'noDocument',
}
