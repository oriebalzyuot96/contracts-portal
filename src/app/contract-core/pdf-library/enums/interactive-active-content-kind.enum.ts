/** Kinds of content that runs, submits, opens or fetches something when a reader opens the file. */
export enum ActiveContentKind {
  JavaScript = 'JavaScript',
  Launch = 'Launch',
  SubmitForm = 'SubmitForm',
  ImportData = 'ImportData',
  UnsafeUri = 'UnsafeUri',
  ExternalFile = 'ExternalFile',
  Rendition = 'Rendition',
  AdditionalActions = 'AdditionalActions',
  Xfa = 'Xfa',
}
