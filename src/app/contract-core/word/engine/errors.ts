/** Why a document could not be read or changed. The app shows a translated message per reason. */
export enum DocxErrorReason {
  Protected = 'protected',
  NotWord = 'notWord',
  NoBody = 'noBody',
  ImageType = 'imageType',
  BadXml = 'badXml',
  /** A Word 97-2003 file saved with a password. */
  DocEncrypted = 'docEncrypted',
  /** A Word 6 or Word 95 binary file. */
  DocTooOld = 'docTooOld',
  WrongPassword = 'wrongPassword',
  /** Encrypted with an algorithm the browser's WebCrypto doesn't offer (RC4, AES-192, MD5...). */
  EncryptionUnsupported = 'encryptionUnsupported',
  /** The encrypted package fails its integrity check. */
  Damaged = 'damaged',
  /** Over the size or part-count limits, or compressed like a zip bomb. */
  TooLarge = 'tooLarge',
  /** An XML part declares a DTD or entities (billion laughs, external entities). */
  UnsafeXml = 'unsafeXml',
}

/** An error the person can act on; the engine itself carries no user-facing text. */
export class DocxError extends Error {
  constructor(readonly reason: DocxErrorReason, detail = '') {
    super(detail || reason);
  }
}
