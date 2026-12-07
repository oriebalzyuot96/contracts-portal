export enum TableDialogMode {
  Insert = 'insert',
  Properties = 'properties',
}

export enum TableVAlign {
  Top = 'top',
  Center = 'center',
  Bottom = 'bottom',
}

/** A table dialog mode, as the enum or its plain value in a template attribute. */
export type TableDialogModeRef = TableDialogMode | `${TableDialogMode}`;
