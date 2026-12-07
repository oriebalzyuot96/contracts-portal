import type { PdfMenuRecipient } from './menu-pdf-menu-recipient.model';
import type { PdfFieldMenuToggle } from './menu-pdf-field-toggle.model';

/** What the menu needs to know beyond the spot it opened on. */
export interface PdfMenuContext {
  /** How many fields are selected, the one right-clicked included. */
  readonly selected?: number;
  /** A text style was copied and waits to be pasted. */
  readonly formatCopied?: boolean;
  /** The right-clicked field has a text style that can be copied or pasted. */
  readonly hasFormat?: boolean;
  /** The screen lets the menu switch recipients; listed only when there are two or more. */
  readonly recipients?: readonly PdfMenuRecipient[] | null;
  /** The fields belong to the screen, which adds copies one at a time. */
  readonly hostOwned?: boolean;
  /** The right-clicked field can be repeated on other pages. */
  readonly canRepeat?: boolean;
  /** Recipients the right-clicked field can be moved to; none hides the row. */
  readonly moveTargets?: readonly PdfMenuRecipient[] | null;
  /** "Add fields by phrase" is offered on an empty spot. */
  readonly anchorFields?: boolean;
  /** Editing the PDF's text is offered here: an empty spot also offers to edit or add text. */
  readonly textTools?: boolean;
  /** Lock / Unlock may act on the field (a field another party owns cannot be unlocked). Defaults to true. */
  readonly lockable?: boolean;
  /** Every field of the multi-selection is locked, so its Lock item unlocks them. */
  readonly selectionLocked?: boolean;
  /** The screen's settings of the right-clicked field, by its business rules (Required...). */
  readonly toggles?: readonly PdfFieldMenuToggle[];
}
