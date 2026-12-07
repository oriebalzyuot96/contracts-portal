/** Separators and headings shared by the editor's context menus. */
import { MenuAction } from '../../core/enums/menu-action.enum';
import type { Editor } from '../../engine/editor';
import { legacyFieldAt } from '../../engine/legacy-form';
import { itemCount } from '../../engine/repeating-section';
import { MenuItem, MenuItemKind } from '../../shared/ui/context-menu/context-menu.types';
import { IconName } from '../../shared/ui/icon/icon-name.enum';
import type { Translate } from './types/editor.types';

export const sep = (id: string): MenuItem => ({ id, label: '', kind: MenuItemKind.Sep });
export const heading = (id: string, label: string): MenuItem => ({
  id,
  label,
  kind: MenuItemKind.Heading,
});

/** The form field items of the text menu: flip a check box and open the options of a legacy form field at the caret. */
export function formItems(ed: Editor, canEdit: boolean, t: Translate): MenuItem[] {
  const item = (id: MenuAction, label: string, icon: IconName, testId: string): MenuItem => ({ id, label: t(label), icon, disabled: !canEdit, testId });
  const repeating = ed.repeatingAt();
  const field = legacyFieldAt(ed);
  return [
    ...(repeating
      ? [
          item(MenuAction.RepeatAdd, 'WORD_EDITOR_REPEAT_ADD', IconName.Plus, 'menu-repeat-add'),
          { ...item(MenuAction.RepeatRemove, 'WORD_EDITOR_REPEAT_REMOVE', IconName.Trash, 'menu-repeat-remove'), disabled: !canEdit || itemCount(repeating.list, repeating.section) < 2 },
        ]
      : []),
    ...(field ? legacyItems(field.kind, item) : []),
  ];
}

function legacyItems(kind: string, item: (id: MenuAction, label: string, icon: IconName, testId: string) => MenuItem): MenuItem[] {
  return [
    ...(kind === 'check' ? [item(MenuAction.LegacyFormToggle, 'WORD_EDITOR_LEGACY_FORM_TOGGLE', IconName.Check, 'menu-legacy-toggle')] : []),
    item(MenuAction.LegacyFormEdit, 'WORD_EDITOR_LEGACY_FORM_OPTIONS', IconName.Settings, 'menu-legacy-options'),
  ];
}

/** Drops separators at either end and any that follow another, so optional groups leave no gaps. */
export function tidySeparators(items: MenuItem[]): MenuItem[] {
  const out: MenuItem[] = [];
  for (const i of items) {
    if (i.kind === MenuItemKind.Sep && (!out.length || out[out.length - 1].kind === MenuItemKind.Sep)) continue;
    out.push(i.submenu ? { ...i, submenu: tidySeparators(i.submenu) } : i);
  }
  while (out.length && out[out.length - 1].kind === MenuItemKind.Sep) out.pop();
  return out;
}
