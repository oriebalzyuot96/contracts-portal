import type { EmptyPagePreset } from '../types/empty-page-preset.types';

/** What an empty page offers to start with, each as the translation key naming it and its icon. */
export const EMPTY_PAGE_PRESETS: readonly {
  readonly id: EmptyPagePreset;
  readonly label: string;
  readonly icon: string;
}[] = [
  { id: 'heading', label: 'PDF_EDITOR_EMPTY_HEADING', icon: 'title' },
  { id: 'paragraph', label: 'PDF_EDITOR_EMPTY_PARAGRAPH', icon: 'notes' },
  { id: 'table', label: 'PDF_EDITOR_EMPTY_TABLE', icon: 'table_chart' },
];
