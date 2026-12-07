import type { PdfaConformance } from '../enums/interactive-pdfa-conformance.enum';
import type { PdfaPart } from '../enums/interactive-pdfa-part.enum';

export interface XmpMetadata {
  title?: string;
  author?: string;
  /** Every dc:creator entry, in order. */
  authors?: string[];
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  creationDate?: Date;
  modificationDate?: Date;
  metadataDate?: Date;
  pdfaPart?: number;
  pdfaConformance?: string;
  /** The packet as text. */
  raw: string;
}

export interface PdfaIdentification {
  part: PdfaPart;
  conformance?: PdfaConformance;
}

export interface MetadataInput {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string | readonly string[];
  creator?: string;
  producer?: string;
  creationDate?: Date;
  modificationDate?: Date;
  language?: string;
  /** PDF/A identification (pdfaid:part and pdfaid:conformance). */
  pdfa?: PdfaIdentification;
}

export interface XmpPacketInput extends MetadataInput {
  metadataDate?: Date;
}

export interface XmpSyncOptions {
  pdfa?: PdfaIdentification;
  language?: string;
}
