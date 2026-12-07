import { ToolbarMenuGroup } from './enums/toolbar-menu-group.enum';
import type { PdfMenuItem } from './models/menu-pdf-menu-item.model';
import type { PdfToolbarMenuEntry, PdfToolbarMenuGroup } from './types/pdf-toolbar-menu.types';

const GROUP_LABELS: Readonly<Record<ToolbarMenuGroup, string>> = {
  [ToolbarMenuGroup.Field]: 'PDF_EDITOR_MENU_GROUP_FIELD',
  [ToolbarMenuGroup.Page]: 'PDF_EDITOR_MENU_GROUP_PAGE',
  [ToolbarMenuGroup.Document]: 'PDF_EDITOR_MENU_GROUP_DOCUMENT',
};

/** Page-menu items that act on the whole document rather than the page. */
const DOCUMENT_ACTIONS: ReadonlySet<string> = new Set(['fieldsList']);

/** Menu items as toolbar rows: each recipient chip becomes a row of its own. */
function entriesOf(items: readonly PdfMenuItem[], group: ToolbarMenuGroup): PdfToolbarMenuEntry[] {
  return items.flatMap((item): PdfToolbarMenuEntry[] =>
    item.kind === 'recipients'
      ? (item.recipients ?? []).map(recipient => ({
          id: `${group}-${item.action}-${recipient.key}`,
          group,
          item,
          recipient,
        }))
      : [{ id: `${group}-${item.action}`, group, item }]
  );
}

/**
 * The right-click menu's items regrouped for the toolbar's menu: the selection's items (the
 * field's, or the multi-selection's) under Field actions, the current page's under Page actions,
 * and the ones about the whole document under Document actions. Items keep their order, labels,
 * shortcuts and enabled state, so both menus offer the same actions under the same rules.
 */
export function toolbarMenuGroups(
  fieldItems: readonly PdfMenuItem[] | null,
  pageItems: readonly PdfMenuItem[]
): PdfToolbarMenuGroup[] {
  const groups: [ToolbarMenuGroup, readonly PdfMenuItem[]][] = [
    [ToolbarMenuGroup.Field, fieldItems ?? []],
    [ToolbarMenuGroup.Page, pageItems.filter(item => !DOCUMENT_ACTIONS.has(item.action))],
    [ToolbarMenuGroup.Document, pageItems.filter(item => DOCUMENT_ACTIONS.has(item.action))],
  ];
  return groups
    .map(([kind, items]) => ({ kind, label: GROUP_LABELS[kind], entries: entriesOf(items, kind) }))
    .filter(group => group.entries.some(entry => entry.item.kind !== 'heading'));
}
