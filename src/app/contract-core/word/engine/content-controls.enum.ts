/** Word content controls the editor can insert and fill (17.5.2, w14:checkbox from [MS-DOCX] 2.6.1). */
export enum ControlKind {
  Checkbox = 'checkbox',
  Dropdown = 'dropdown',
  Date = 'date',
  Text = 'text',
  Picture = 'picture',
}

/** w:lock (17.5.2.23): sdtLocked keeps the control from being deleted, contentLocked its content from being edited. */
export enum ControlLock {
  Unlocked = 'unlocked',
  SdtLocked = 'sdtLocked',
  ContentLocked = 'contentLocked',
  SdtContentLocked = 'sdtContentLocked',
}

export enum ControlCalendar {
  Gregorian = 'gregorian',
  Hijri = 'hijri',
}
