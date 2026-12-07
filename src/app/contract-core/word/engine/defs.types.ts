/** The style and list definition parts. Edits replace them with changed copies, so undo can keep the old ones. */
export interface DefsState {
  styles: Document | null;
  numbering: Document | null;
  /** The theme part; absent where only styles and numbering are given. */
  theme?: Document | null;
}

/** Gives copies of the definition parts to change; a part is copied on first use. */
export interface DefsEdit {
  styles(): Document;
  numbering(): Document;
}
