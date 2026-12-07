import type { PdfShortcut } from './shortcuts-pdf-shortcut.model';

export interface PdfShortcutGroup {
  /** Translation key of the group title. */
  readonly title: string;
  readonly items: readonly PdfShortcut[];
}
