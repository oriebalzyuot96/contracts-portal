import { DocImportWarning } from './import-warning.enum';

/** A converted Word 97-2003 document: the .docx package and what it could not carry over exactly. */
export interface DocConversion {
  bytes: Uint8Array;
  warnings: DocImportWarning[];
}
