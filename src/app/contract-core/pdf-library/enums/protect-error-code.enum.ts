/** Why protecting or unprotecting a document was refused. */
export enum ProtectErrorCode {
  AlreadyProtected = 'alreadyProtected',
  NotProtected = 'notProtected',
  WrongPassword = 'wrongPassword',
  OwnerPasswordRequired = 'ownerPasswordRequired',
  MissingOwnerPassword = 'missingOwnerPassword',
  PasswordTooLong = 'passwordTooLong',
  PasswordProhibitedCharacter = 'passwordProhibitedCharacter',
  PasswordBidi = 'passwordBidi',
  PasswordNotEncodable = 'passwordNotEncodable',
  SignedDocument = 'signedDocument',
  UnsupportedHandler = 'unsupportedHandler',
  MalformedEncryption = 'malformedEncryption',
  InputTooLarge = 'inputTooLarge',
  InvalidCipherInput = 'invalidCipherInput',
}
