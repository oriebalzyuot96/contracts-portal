import type { SaveMode } from '../enums/save-mode.enum';
import type { EmbedTrueTypeOptions } from '../fonts/truetype';

export type EmbedFontOptions = EmbedTrueTypeOptions;

export interface LoadOptions {
  /** Open an encrypted file that cannot be decrypted, to count, copy or reorder its pages as they are. */
  ignoreEncryption?: boolean;
  /** The password for an encrypted file (user or owner); the empty password is tried by default. */
  password?: string;
  /** Stamp Producer and ModDate (and Creator, CreationDate when missing). Default true. */
  updateMetadata?: boolean;
}

export interface SaveOptions {
  /** Full rewrite (the default), incremental append, or a choice made from the file and the change. */
  mode?: SaveMode;
  /** Pack objects into compressed object streams on a full save. Default true. */
  useObjectStreams?: boolean;
  /**
   * Write a blank page when the document has none; the open document itself never changes.
   * Default true only for a document made with `create` whose pages were never added, removed or
   * copied; false for a loaded file, so an empty file stays empty.
   */
  addDefaultPage?: boolean;
  /** On a full save of an encrypted file, write it decrypted instead of keeping its encryption. */
  decrypt?: boolean;
  /** Keep one copy of identical fonts, images and other resources on a full save. Default true. */
  dedupe?: boolean;
  /**
   * Allow a save that invalidates the signatures of a signed file: a full rewrite, or an
   * incremental update that changes page content, resources or the page tree.
   */
  allowBreakingSignatures?: boolean;
  /** Receives the offset each appended object was written at (incremental saves). */
  offsets?: Map<number, number>;
}

export interface AttachmentOptions {
  mimeType?: string;
  description?: string;
  creationDate?: Date;
  modificationDate?: Date;
}
