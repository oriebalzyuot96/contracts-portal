import type { AfRelationship } from '../enums/interactive-af-relationship.enum';

export interface PdfAttachment {
  /** The key in the embedded files tree. */
  name: string;
  fileName: string;
  description?: string;
  mimeType?: string;
  size?: number;
  creationDate?: Date;
  modificationDate?: Date;
  afRelationship?: string;
  /** The decoded bytes; undefined when the file spec has no readable stream. */
  data?: Uint8Array;
}

export interface AttachmentOptions {
  mimeType?: string;
  description?: string;
  creationDate?: Date;
  modificationDate?: Date;
  /** Also lists the file in the catalog's /AF array with this relationship (PDF/A-3). */
  afRelationship?: AfRelationship;
}

export interface ReadAttachmentOptions {
  /** Decode the files' bytes. Default true. */
  withData?: boolean;
}
