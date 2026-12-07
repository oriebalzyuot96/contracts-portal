import { EditorLook } from '../enums/look.enum';

/**
 * The Simple / Advanced design switch: whether the header shows it, and the design the editor starts
 * in. While the switch shows, the person's remembered choice wins over `start`.
 */
export interface AdvancedLookFeature {
  switch: boolean;
  start: EditorLook;
}

export const DEFAULT_ADVANCED_LOOK: AdvancedLookFeature = {
  switch: true,
  start: EditorLook.Simple,
};

/**
 * Optional parts of the editor's chrome. The defaults give a plain Word editor with download, the
 * light and dark switch, the accessibility panel, and the text fields, find, comments and styles
 * panels; the embedding page turns the rest on.
 */
export interface WordEditorFeatures {
  /** The logo and file name at the start of the top bar. */
  header: boolean;
  /** The row of working modes (edit, suggest, approve, comment, view, and sign and check with `signatures`). */
  modes: boolean;
  /** The person picker that names the author of comments and tracked changes. */
  users: boolean;
  /** The restrict editing (lock) button. */
  protection: boolean;
  /** Signature fields: the fields panel, the Sign and Check modes, field menu items, signed and JSON export. */
  signatures: boolean;
  /** The Variables panel that lists, highlights and inserts the document's placeholders. */
  placeholders: boolean;
  /** Insert > Import from PDF…: a PDF turned into Word content, at the cursor or in place of the document. */
  importPdf: boolean;
  /** Insert text from a picture or a scanned PDF (OCR); off until it has been tested. */
  ocr: boolean;
  /** The review panel (tracked changes) and the review bar over the page. */
  review: boolean;
  /** The version history panel (versions kept in this browser). */
  versions: boolean;
  /** The download menu: the document as .docx, and print. */
  download: boolean;
  /** The document as PDF and PDF/A: the download menu items, the phone menu and the commands; on unless set to false. */
  exportPdf?: boolean;
  /** The light and dark switch; off keeps the editor light. */
  theme: boolean;
  /** The theme colour choices in the display panel; off keeps the default colour. */
  accentColours: boolean;
  /** The display and accessibility panel; off keeps the default display settings. */
  display: boolean;
  /** Interface sounds and their settings. */
  sounds: boolean;
  /** The page thumbnails rail is open when the editor starts; the status bar still toggles it. */
  thumbnailsOpen: boolean;
  /** The Simple / Advanced design switch; `false` hides it and keeps the editor Simple. */
  advancedLook: boolean | Partial<AdvancedLookFeature>;
  /** The Character (Font) dialog: its toolbar button, text menu item, command and Ctrl+D. */
  characterDialog: boolean;
  /** The Classic / Modern choice for the page thumbnails; off keeps the classic side rail. */
  thumbnailStyles: boolean;
  /** "Read as text" in the page look menu: the document as a book with a cover and pages. */
  bookReader: boolean;
  /** The steps to add a voice, shown the first time Read Aloud finds no voice for a language. */
  voiceHelp: boolean;
  /** The Violet colour theme in the display panel: violet accent and a lavender desk around the pages. */
  violetPalette: boolean;
}

export const WCE_BASIC_FEATURES: WordEditorFeatures = {
  header: false,
  modes: false,
  users: false,
  protection: false,
  signatures: false,
  placeholders: true,
  importPdf: true,
  ocr: false,
  review: false,
  versions: false,
  download: true,
  exportPdf: true,
  theme: true,
  accentColours: false,
  display: true,
  sounds: false,
  thumbnailsOpen: true,
  advancedLook: false,
  characterDialog: true,
  thumbnailStyles: false,
  bookReader: false,
  voiceHelp: false,
  violetPalette: false,
};

export const WCE_ALL_FEATURES: WordEditorFeatures = {
  header: true,
  modes: true,
  users: true,
  protection: true,
  signatures: true,
  placeholders: true,
  importPdf: true,
  ocr: false,
  review: true,
  versions: true,
  download: true,
  exportPdf: true,
  theme: true,
  accentColours: true,
  display: true,
  sounds: true,
  thumbnailsOpen: false,
  advancedLook: DEFAULT_ADVANCED_LOOK,
  characterDialog: true,
  thumbnailStyles: true,
  bookReader: true,
  voiceHelp: true,
  violetPalette: true,
};
