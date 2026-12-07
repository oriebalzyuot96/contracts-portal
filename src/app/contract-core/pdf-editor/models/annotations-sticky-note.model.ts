export interface StickyNote {
  readonly text: string;
  /** Paper colour of the note. */
  readonly color: string;
  /** The comment was dealt with; it stays on the page but leaves the comments list. */
  readonly resolved?: boolean;
}
