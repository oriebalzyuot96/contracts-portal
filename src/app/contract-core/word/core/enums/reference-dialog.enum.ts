export enum ReferenceDialogMode {
  Bookmark = 'bookmark',
  Crossref = 'crossref',
}

export enum ReferenceSource {
  Heading = 'heading',
  Bookmark = 'bookmark',
  Caption = 'caption',
}

export enum ReferenceShow {
  Text = 'text',
  Page = 'page',
}

/** A reference dialog mode, as the enum or its plain value in a template attribute. */
export type ReferenceDialogModeRef = ReferenceDialogMode | `${ReferenceDialogMode}`;
