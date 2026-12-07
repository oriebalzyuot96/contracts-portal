/** What redaction does with an image a rectangle covers only in part. */
export enum PartialImageMode {
  /** Blank the covered pixels and keep the rest. */
  Blank = 'blank',
  /** Remove the whole image. */
  Remove = 'remove',
}
