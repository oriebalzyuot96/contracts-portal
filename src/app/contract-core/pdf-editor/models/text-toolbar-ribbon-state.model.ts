import type { PdfEditorFeatures } from './features-pdf-editor-features.model';

/** What the tools depend on, read from the text service and the editor. */
export interface RibbonState {
  features: PdfEditorFeatures;
  /** The editor's PDF library panels are present. */
  panels: boolean;
  hasBox: boolean;
  textBox: boolean;
  canUndo: boolean;
  canRedo: boolean;
  findOpen: boolean;
  emojiOpen: boolean;
  inkOn: boolean;
  inkHighlighter: boolean;
  listening: boolean;
  dictationSupported: boolean;
  checkOpen: boolean;
  issues: number;
  applying: boolean;
  pageImagesOpen: boolean;
  suggestWords: boolean;
}
