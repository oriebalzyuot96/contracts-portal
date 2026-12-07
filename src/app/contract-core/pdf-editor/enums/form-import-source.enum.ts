/** Where the form fields being imported come from. */
export enum FormImportSource {
  /** The document shown in the editor. */
  ThisFile = 'this-file',
  /** Another PDF the person picked, read only for its fields. */
  OtherFile = 'other-file',
}
