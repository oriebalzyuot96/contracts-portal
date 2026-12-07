import type { ToolbarMenuGroup } from '../enums/toolbar-menu-group.enum';
import type { PdfMenuItem } from '../models/menu-pdf-menu-item.model';
import type { PdfMenuRecipient } from '../models/menu-pdf-menu-recipient.model';

/** One row of the toolbar's menu: a right-click menu item, or one of its recipient chips. */
export interface PdfToolbarMenuEntry {
  /** Unique within the menu, for tracking and test ids. */
  readonly id: string;
  readonly group: ToolbarMenuGroup;
  readonly item: PdfMenuItem;
  /** Set for a recipient chip: pick the recipient to add for, or move the field to it. */
  readonly recipient?: PdfMenuRecipient;
}

/** A section of the toolbar's menu with its heading (a translation key). */
export interface PdfToolbarMenuGroup {
  readonly kind: ToolbarMenuGroup;
  readonly label: string;
  readonly entries: readonly PdfToolbarMenuEntry[];
}
