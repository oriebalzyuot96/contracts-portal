/** Where turning the file's own form fields into the editor's fields is. */
export enum FormImportStage {
  Idle = 'idle',
  /** Opened from the menu for a file without form fields. */
  Empty = 'empty',
  /** Reading the file's form, opened from the menu. */
  Reading = 'reading',
  /** Waiting for the person to pick another PDF. */
  Pick = 'pick',
  /** The other PDF picked could not be read. */
  Unreadable = 'unreadable',
  /** The person is asked whether to add them. */
  Offered = 'offered',
  Adding = 'adding',
  Done = 'done',
  Failed = 'failed',
}
