/**
 * A button of the equation palette: `insert` goes in at the caret, which then stands `caret`
 * characters into it (at its end when absent). `key` names a structure; symbols are named by their command.
 */
export interface EquationPaletteItem {
  show: string;
  insert: string;
  caret?: number;
  key?: string;
}
