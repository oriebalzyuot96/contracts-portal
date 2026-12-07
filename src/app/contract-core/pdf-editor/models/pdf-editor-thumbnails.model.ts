export interface PdfDocItem {
  name?: string;
  numPages?: number;
  needsSignature?: boolean;
  /** Null while the file has not been read yet; absent when the host does not say. */
  proxy?: object | null;
}

export type ThumbnailLayout = 'small' | 'large';

/** Required fields the signer can fill on one page of the main document. */
export interface PageFieldStatus {
  pending: number;
  done: number;
}

export type ThumbnailRailDoc = { kind: 'uploaded' } | { kind: 'attachment'; index: number };
