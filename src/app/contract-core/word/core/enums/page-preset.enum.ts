/** Word's zoom presets beside the view modes: One Page, Multiple Pages, Page Width; null for a plain zoom. */
export enum PagePreset {
  One = 'one',
  Multi = 'multi',
  Width = 'width',
  /** Facing pages: page 1 alone on the right (on the left in right-to-left documents), then spreads. */
  Book = 'book',
}
