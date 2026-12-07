import type { PdfMenuAction } from '../types/menu-pdf-menu-action.types';
import type { PdfMenuRecipient } from './menu-pdf-menu-recipient.model';

export interface PdfMenuItem {
  readonly action: PdfMenuAction;
  readonly label: string;
  readonly shortcut?: string;
  readonly disabled: boolean;
  readonly danger?: boolean;
  readonly separatorBefore?: boolean;
  /** For "add" items: the field type's name, translated into the label. */
  readonly typeLabel?: string;
  /** For "add" items: the field type's icon; such items show as tiles in a grid. */
  readonly icon?: string;
  /** A yes/no row: shown with a check when on. */
  readonly checked?: boolean;
  /** An add tile the one-per-page rule refuses here: shown disabled, with the rule explained. */
  readonly limited?: boolean;
  /** For signature and initials: how many the recipient has on this page, out of one. */
  readonly pageCount?: number;
  /** For other types: how many the recipient already has on this page (no limit). */
  readonly typeCount?: number;
  /** A heading row, or the row of recipient chips, instead of a command. */
  readonly kind?: 'item' | 'heading' | 'recipients';
  /** Values for the label, such as the number of selected fields. */
  readonly params?: Record<string, string | number>;
  readonly recipients?: readonly PdfMenuRecipient[];
  /** What a chip does: make the recipient current for adding (default), or move the field to it. */
  readonly chipAction?: 'pick' | 'move';
}
