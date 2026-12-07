/** Formats the open document can be exported to besides .docx and PDF, as Collabora offers them. */
export enum DocumentFormat {
  Odt = 'odt',
  Epub = 'epub',
  Html = 'html',
  Text = 'txt',
  /** A Word template: the document as a .dotx (a .dotm with macros). */
  Template = 'dotx',
  Rtf = 'rtf',
  Doc = 'doc',
}
