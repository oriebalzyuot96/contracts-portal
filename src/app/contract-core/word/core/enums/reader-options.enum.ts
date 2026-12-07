/** Read mode's text column: Word's Immersive Reader column widths. */
export enum ReadColumn {
  Narrow = 'narrow',
  Moderate = 'moderate',
  Wide = 'wide',
}

/** Read mode's page colour; it tints the screen only and never changes the document. */
export enum ReadColor {
  None = 'none',
  Sepia = 'sepia',
  Inverse = 'inverse',
}

/** How many lines read mode's line focus leaves bright; 0 is off. */
export type ReadFocus = 0 | 1 | 3 | 5;

export const READ_FOCUS: readonly ReadFocus[] = [0, 1, 3, 5];
