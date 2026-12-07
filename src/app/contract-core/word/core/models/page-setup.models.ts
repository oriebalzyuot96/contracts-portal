import type { SectionLayout } from '../../engine/page-setup';
/** Page setup as the dialog edits it: centimetres, portrait paper size, start/end margins. */
export interface PageSetupValues {
  paperWidth: number;
  paperHeight: number;
  landscape: boolean;
  top: number;
  bottom: number;
  start: number;
  end: number;
  columns: number;
  pageFormat: SectionLayout['pageFormat'];
  pageStart: SectionLayout['pageStart'];
  lineNumbers: SectionLayout['lineNumbers'];
  lineNumberStep?: SectionLayout['lineNumberStep'];
  lineNumberStart?: SectionLayout['lineNumberStart'];
  /** Page border colour (hex without #), or null for none. */
  border: string | null;
  /** Binding margin in centimetres, on the side or at the top of the page. */
  gutter: number;
  gutterPosition: 'side' | 'top';
  /** Facing pages: the start and end margins are inside and outside, and even pages swap them. */
  mirror: boolean;
  vAlign: 'top' | 'center' | 'bottom' | 'both';
}

/** What the dialog opens with: the current section's values and the text direction. */
export interface PageSetupRequest {
  values: PageSetupValues;
  /** Right-to-left document: the start margin is the right one. */
  rtl: boolean;
  sections: number;
  /** Text is selected, so the setup can apply to the selection alone. */
  hasSelection: boolean;
}
