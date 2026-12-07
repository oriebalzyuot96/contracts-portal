import type { TextStyle } from './text-edit-text-style.model';

/** A word or space of a line, placed for drawing: in its own direction, left to right on the line. */
export interface PlacedAtom {
  readonly text: string;
  readonly style: TextStyle;
  readonly dir: 'ltr' | 'rtl';
  readonly width: number;
  readonly space: boolean;
}
