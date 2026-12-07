/** Why replacing is not offered right now. */
export enum ReplaceBlock {
  /** The editor is not in a text editing mode. */
  NotEditing = 'notEditing',
  /** This screen does not allow changing the file (viewing, signing, attachments). */
  ReadOnly = 'readOnly',
}
