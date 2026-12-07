/** What `checkLinearization` found wrong with a file that claims to be linearized. */
export enum LinearizationProblemCode {
  /** No linearization parameter dictionary in the first 1024 bytes. */
  NoParameterDictionary = 'no-parameter-dictionary',
  /** A required key is missing or not a number. */
  MissingKey = 'missing-key',
  /** /L is not the file length: the file was changed (usually by an incremental save). */
  LengthMismatch = 'length-mismatch',
  /** /N is not the number of pages. */
  PageCountMismatch = 'page-count-mismatch',
  /** /O is not the object number of the first page. */
  FirstPageObjectMismatch = 'first-page-object-mismatch',
  /** /H does not point at a stream object inside the file. */
  HintStreamInvalid = 'hint-stream-invalid',
  /** /E is outside the file or before an object of the first page. */
  EndOfFirstPageInvalid = 'end-of-first-page-invalid',
  /** No cross-reference table and trailer right after the parameter dictionary. */
  FirstPageXrefInvalid = 'first-page-xref-invalid',
  /** The first-page section does not index the catalog or the first page. */
  FirstPageXrefIncomplete = 'first-page-xref-incomplete',
  /** The first-page trailer's /Prev does not point at the main cross-reference table. */
  PrevMismatch = 'prev-mismatch',
  /** /T is not the white-space before the first entry of the main cross-reference table. */
  MainXrefMismatch = 'main-xref-mismatch',
  /** The last startxref does not point at the first-page cross-reference table. */
  StartXrefMismatch = 'start-xref-mismatch',
  /** The hint stream could not be decoded. */
  HintTableUnreadable = 'hint-table-unreadable',
  /** A page does not start where the page offset hint table says it does. */
  HintPageOffsetMismatch = 'hint-page-offset-mismatch',
}
