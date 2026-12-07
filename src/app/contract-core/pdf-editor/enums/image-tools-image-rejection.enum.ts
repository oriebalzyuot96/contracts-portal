/** Why a chosen file was not added as a picture. */
export enum ImageRejection {
  Unsupported = 'unsupported',
  TooLarge = 'tooLarge',
  Unreadable = 'unreadable',
  TooMany = 'tooMany',
  TotalTooLarge = 'totalTooLarge',
}
