import { InjectionToken } from '@angular/core';

/** What the signer does with a file: sign it, only read it, or sign the promissory note. */
export type PdfReaderFileKind = 'sign' | 'read' | 'note';

/** A file of the contract the reader can read as a book. */
export interface PdfReaderFile {
  /** Stays the same for the file while the page is open. */
  readonly id: string;
  readonly name: string;
  readonly kind: PdfReaderFileKind;
  /** The file on screen now. */
  readonly current: boolean;
  /** The PDF as a data URL, blob or web address, or bare base64; null when it cannot be had. */
  source(): Promise<string | null>;
}

/** What a screen tells the reader view's book cover about the contract it shows. */
export interface PdfReaderCover {
  /** The sender's logo (an image URL or data URL); null shows the product mark. */
  logo(): string | null;
  /** The contract's reference number, when it has one. */
  reference(): string | null;
  /** The contract's files; without them, or with one, the reader reads the document on screen. */
  files?(): readonly PdfReaderFile[];
}

export const PDF_READER_COVER = new InjectionToken<PdfReaderCover>('PDF_READER_COVER');

export const PDF_READER_FALLBACK_LOGO = '/assets/images/logo-mark.svg';
