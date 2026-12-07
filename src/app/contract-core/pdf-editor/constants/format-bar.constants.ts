import { ClauseStyle } from '../enums/format-bar-clause-style.enum';

export const PARAGRAPH_GAPS = [0, 3, 6, 9, 12, 18, 24];

export const CLAUSE_STYLES: readonly { key: ClauseStyle; icon: string; label: string }[] = [
  { key: ClauseStyle.Numbered, icon: 'format_list_numbered', label: 'PDF_EDITOR_CLAUSE_NUMBERED' },
  { key: ClauseStyle.Bulleted, icon: 'format_list_bulleted', label: 'PDF_EDITOR_CLAUSE_BULLETED' },
  { key: ClauseStyle.Sub, icon: 'subdirectory_arrow_right', label: 'PDF_EDITOR_CLAUSE_SUB' },
  { key: ClauseStyle.Main, icon: 'format_align_left', label: 'PDF_EDITOR_CLAUSE_MAIN' },
  { key: ClauseStyle.Plain, icon: 'format_clear', label: 'PDF_EDITOR_CLAUSE_PLAIN' },
];
