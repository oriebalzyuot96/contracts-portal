import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { PageAction, TableAction } from '../../core/enums/editor-action.enum';
import { CommandId } from '../../core/services/command-registry/enums/command-id.enum';
import { CommandRegistryService } from '../../core/services/command-registry/command-registry.service';
import { MenuItem, MenuItemKind } from '../../shared/ui/context-menu/context-menu.types';
import { Translate } from './types/editor.types';
import type { ClauseMenuContext } from './models/menu-keys.model';

/** Context-menu items that are editor commands with a shortcut, by menu id. */
const MENU_COMMANDS: Partial<Record<string, string>> = {
  [MenuAction.Cut]: CommandId.Cut,
  [MenuAction.CopyText]: CommandId.Copy,
  [MenuAction.PasteText]: CommandId.Paste,
  [MenuAction.PastePlain]: CommandId.PastePlain,
  [MenuAction.PasteSpecial]: CommandId.PasteSpecial,
  [MenuAction.Comment]: CommandId.Comment,
  [MenuAction.Painter]: CommandId.Painter,
  [MenuAction.Shortcuts]: CommandId.Shortcuts,
  [MenuAction.Character]: CommandId.Character,
  [MenuAction.Tabs]: CommandId.Tabs,
  [MenuAction.Redact]: CommandId.Redact,
  [MenuAction.Synonyms]: CommandId.Thesaurus,
  [MenuAction.Language]: CommandId.Language,
  [MenuAction.LinkInsert]: CommandId.Link,
  [MenuAction.LinkEdit]: CommandId.Link,
  [MenuAction.Search]: 'find',
  [MenuAction.IndentLess]: 'outdent',
  [MenuAction.IndentMore]: 'indent',
  [MenuAction.FieldUpdate]: 'update-fields',
  [MenuAction.Paragraph]: 'paragraph-dialog',
  ['sub-bullets']: 'bullets',
  ['sub-numbering']: 'numbers',
  [MenuPrefix.Page + PageAction.Break]: CommandId.PageBreak,
  [MenuPrefix.Table + TableAction.Properties]: 'table-properties',
};

/** The command id whose shortcut a menu item shows, or undefined when it has none. */
export function menuCommand(id: string): string | undefined {
  return MENU_COMMANDS[id];
}

/** The menu, rows and submenus included, with every command's keys as the registry writes them for this platform. */
export function withRegistryKeys(items: MenuItem[], registry: CommandRegistryService): MenuItem[] {
  return items.map((item) => {
    const id = MENU_COMMANDS[item.id];
    const kbd = id ? registry.kbd(id) : '';
    const out = kbd ? { ...item, kbd } : item;
    if (out.submenu) return { ...out, submenu: withRegistryKeys(out.submenu, registry) };
    if (out.children) return { ...out, children: withRegistryKeys(out.children, registry) };
    return out;
  });
}

/** Locking or unlocking the clause, then the keyboard shortcuts, at the end of the text menu. */
export function clauseAndHelpItems(ctx: ClauseMenuContext, t: Translate): MenuItem[] {
  const items: MenuItem[] = [{ id: 'sep-help', label: '', kind: MenuItemKind.Sep }];
  if (ctx.inBody && ctx.locked) items.push({ id: MenuAction.UnlockClause, label: t('WORD_EDITOR_CLAUSE_UNLOCK'), icon: 'lock', testId: 'menu-unlock-clause' });
  else if (ctx.inBody) items.push({ id: MenuAction.LockClause, label: t('WORD_EDITOR_CLAUSE_LOCK'), icon: 'lock', disabled: !ctx.canEdit, testId: 'menu-lock-clause' });
  items.push({ id: MenuAction.Shortcuts, label: t('WORD_EDITOR_SHORTCUTS_TITLE'), icon: 'keyboard', testId: 'menu-shortcuts' });
  return items;
}
