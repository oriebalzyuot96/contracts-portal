/** What a person sees and edits of a document's properties. */
export interface DocumentProperties {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate?: Date;
  modificationDate?: Date;
  pageCount: number;
  /** The version from the file header, such as 1.7; null for a document that was never saved. */
  version: string | null;
  signed: boolean;
  encrypted: boolean;
  tagged: boolean;
  hasJavaScript: boolean;
  hasXmp: boolean;
  /** Embedded files in the attachments list. */
  attachments: number;
}

/** The text properties to set (an empty text clears one; left out keeps it) and whether to scrub. */
export interface DocumentPropertiesChange {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  /** Clears the identifying properties, XMP, attachments and scripts. See `removeSensitiveProperties`. */
  removeSensitive?: boolean;
}

/** What `removeSensitiveProperties` took out. */
export interface SensitiveRemoval {
  /** Entries removed from the information dictionary. */
  infoEntries: number;
  /** XMP packets removed (the document's and its pages'). */
  xmpPackets: number;
  attachments: number;
  /** Scripts and other active actions removed. */
  activeContent: number;
}
