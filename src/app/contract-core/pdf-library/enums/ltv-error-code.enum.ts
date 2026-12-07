/** Why an LTV operation was refused. */
export enum LtvErrorCode {
  Encrypted = 'encrypted',
  CannotAppend = 'cannot-append',
  NoPages = 'no-pages',
  FieldNameTaken = 'field-name-taken',
  PlaceholderSize = 'placeholder-size',
  PlaceholderNotFound = 'placeholder-not-found',
  TokenTooLarge = 'token-too-large',
  InvalidHex = 'invalid-hex',
  InvalidToken = 'invalid-token',
  InvalidDer = 'invalid-der',
  TooMuchData = 'too-much-data',
}
