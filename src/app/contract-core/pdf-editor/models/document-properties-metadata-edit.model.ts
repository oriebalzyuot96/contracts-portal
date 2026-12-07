import type { DocumentPropertiesChange } from '@contract-core/pdf-library/interactive';

/** A page edit that changes the document's properties, or removes the identifying ones. */
export interface MetadataEdit {
  readonly kind: 'metadata';
  readonly change: DocumentPropertiesChange;
}
