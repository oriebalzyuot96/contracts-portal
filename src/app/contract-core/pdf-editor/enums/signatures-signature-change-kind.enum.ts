/** The kind of change made after signing. */
export enum SignatureChangeKind {
  LaterSignature = 'laterSignature',
  ValidationData = 'validationData',
  FormFill = 'formFill',
  Annotation = 'annotation',
  Metadata = 'metadata',
  Content = 'content',
}
