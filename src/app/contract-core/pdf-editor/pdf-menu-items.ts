import { menuItemAllowed, menuItems } from './pdf-menu';
import { type PdfMenuItem } from './models/menu-pdf-menu-item.model';
import { type PdfMenuState } from './models/menu-pdf-menu-state.model';
import type { PdfEditorContext } from './services/context/pdf-context.service';
import { fieldKey, type PdfFieldStore } from './services/field-store/pdf-field-store.service';

/**
 * The items of the menu opened at `menu`, as the environment allows them: what the right-click
 * menu shows, and what the toolbar's menu repeats for the selection and the current page.
 */
export function contextMenuItems(
  menu: PdfMenuState,
  context: PdfEditorContext,
  store: PdfFieldStore,
  pages: number,
  options: { toolbar?: boolean } = {}
): PdfMenuItem[] {
  const selected = store.selectedIds();
  const inSelection = !!menu.field && selected.has(fieldKey(menu.field));
  const several = inSelection && selected.size > 1;
  const allowed = menuItems(menu, pages, store.clipboard() !== null, context.addableTypes(), {
    selected: inSelection ? selected.size : 1,
    formatCopied: context.painter() !== null,
    hasFormat: !!menu.field && context.hasFormat(menu.field),
    recipients: context.recipients(),
    toggles: menu.field && !several ? (context.fieldToggles?.(menu.field) ?? []) : [],
    hostOwned: context.hostOwned(),
    canRepeat: !!menu.field && context.canRepeat(menu.field),
    moveTargets: menu.field && !several ? context.moveTargets(menu.field) : null,
    textTools: context.textMenu(),
    anchorFields:
      context.features().anchorPlacement && context.features().addFromMenu && !options.toolbar,
    lockable: !menu.field || context.canToggleLock(menu.field),
    selectionLocked: store.selectedFields().every(field => !!field.immutable),
  }).filter(
    item =>
      menuItemAllowed(item.action, context.features()) &&
      !(options.toolbar && (item.action.startsWith('add:') || item.action.startsWith('recipient:')))
  );
  return allowed.length && allowed[0].separatorBefore
    ? [{ ...allowed[0], separatorBefore: false }, ...allowed.slice(1)]
    : allowed;
}
