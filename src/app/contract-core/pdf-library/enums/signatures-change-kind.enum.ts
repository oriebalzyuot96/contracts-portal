/** What a change made after a signed revision is. */
export enum ChangeKind {
  Signature = 'signature',
  Dss = 'dss',
  FormFill = 'form-fill',
  Annotation = 'annotation',
  Metadata = 'metadata',
  LockedField = 'locked-field',
  Other = 'other',
}
