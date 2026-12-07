/** The three list galleries of the toolbar, like Word's Bullets, Numbering and Multilevel List. */
export enum ListGallery {
  Bullet = 'bullet',
  Number = 'number',
  Multi = 'multi',
}

/** Commands at the end of the list galleries; library entries use `preset:` and `recent:` values. */
export enum ListMenuAction {
  Define = 'action:define',
  Restart = 'action:restart',
  Continue = 'action:continue',
  SetValue = 'action:value',
}

/** Commands at the end of the style gallery; other values are style ids. */
export enum StyleAction {
  New = 'action:new-style',
  Manage = 'action:manage-styles',
}

/** What the styles pane lists. */
export enum StyleFilter {
  Recommended = 'recommended',
  Paragraph = 'paragraph',
  Character = 'character',
  Linked = 'linked',
  Table = 'table',
}
