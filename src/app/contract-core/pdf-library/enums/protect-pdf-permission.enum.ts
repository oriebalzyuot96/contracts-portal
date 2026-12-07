/** What a reader opened with the user password may do (ISO 32000-2, table 22). */
export enum PdfPermission {
  /** Print, at low resolution unless `PrintHighQuality` is also granted. */
  Print = 'print',
  PrintHighQuality = 'printHighQuality',
  /** Change the content other than through the more specific permissions below. */
  Modify = 'modify',
  /** Copy or extract text and graphics. */
  Copy = 'copy',
  /** Add or change annotations (and fill form fields). */
  Annotate = 'annotate',
  /** Fill existing form fields, signature fields included. */
  FillForms = 'fillForms',
  /** Extract text for accessibility tools. */
  Accessibility = 'accessibility',
  /** Insert, rotate or delete pages; create bookmarks. */
  Assemble = 'assemble',
}
