export interface ClauseMenuContext {
  canEdit: boolean;
  inBody: boolean;
  /** The caret is in a locked clause. */
  locked: boolean;
}
