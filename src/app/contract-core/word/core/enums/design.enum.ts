/** Layout > Hyphenation menu: automatic hyphenation on or off, an optional hyphen at the caret, manual hyphenation of the selection, or the options dialog. */
export enum HyphenationAction {
  Auto = 'auto',
  None = 'none',
  Optional = 'optional',
  Manual = 'manual',
  Options = 'options',
}

/** Entries of the Design menus that open a dialog instead of applying a preset. */
export enum DesignChoice {
  Gallery = 'design:gallery',
  Themes = 'design:themes',
  Custom = 'design:custom',
  FillEffects = 'design:fill-effects',
  PageBorders = 'design:page-borders',
  SetDefault = 'design:set-default',
  ClearDefault = 'design:clear-default',
  Improve = 'design:improve',
}
