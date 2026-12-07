import type { TextStyle } from './text-edit-text-style.model';

/** A piece of text with the look it is drawn in; the stored text is never changed. */
export interface CharPart {
  readonly text: string;
  readonly style: TextStyle;
}
