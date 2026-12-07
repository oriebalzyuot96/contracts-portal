import { Editor } from '../../engine/editor';
import { paragraphText } from '../../engine/model';
import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { PageAction, TableAction } from '../../core/enums/editor-action.enum';
import { MenuItem } from '../../shared/ui/context-menu/context-menu.types';
import { TextMenuContext, WordAt } from './models/editor.model';
import { Translate } from './types/editor.types';
import { sep, formItems, tidySeparators } from './menu-items.util';
import { marginMenu } from './margin-menu';
import {
  clipboardItems,
  commentItems,
  fieldItems,
  formatItems,
  hyperlinkItems,
  insertItems,
  listItems,
  lookupItems,
  menuItem,
  revisionItems,
  spellingItems,
} from './text-menu-parts';
import { tableMenuItems } from './table-menu';

/**
 * The menu for text, in Word's order: spelling, the tracked change, the comment, field and link at
 * the caret, the clipboard, the table, formatting and lists, look-up, link and comment, then this
 * editor's own commands and the page.
 */
export function textMenu(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const { editor: ed, canEdit: edit } = ctx;
  if (ctx.inMargin) return marginMenu(ctx, t);
  const word = wordAtCaret(ed)?.text ?? '';
  return tidySeparators([
    ...(ed.story?.startsWith('part:')
      ? [menuItem(MenuAction.CloseHeaderFooter, t('WORD_EDITOR_MENU_CLOSE_HEADER_FOOTER'), 'x', { testId: 'menu-close-header-footer' }), sep('s-part')]
      : []),
    ...spellingItems(ctx, t),
    ...revisionItems(ctx, t),
    ...commentItems(ctx, t),
    ...fieldItems(ctx, t),
    ...hyperlinkItems(ctx, t),
    ...clipboardItems(ctx, t),
    ...tableMenuItems(ctx, t),
    sep('s-format'),
    ...formatItems(ctx, t),
    ...listItems(ctx, t),
    sep('s-lookup'),
    ...lookupItems(ctx, t, word),
    sep('s-insert'),
    ...insertItems(ctx, t),
    sep('s-extra'),
    ...extraItems(ctx, t),
    ...(edit ? [sep('s-page'), pageSubmenu(ctx, t)] : []),
  ]);
}

/** This editor's own commands that Word's menu does not have: fields, placeholders, clauses and forms. */
function extraItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const { editor: ed, canEdit: edit } = ctx;
  return [
    menuItem(MenuAction.Placeholder, t('WORD_EDITOR_ADD_PLACEHOLDER'), 'braces', { disabled: !edit, testId: 'menu-add-placeholder' }),
    ...(ctx.signatures
      ? [menuItem(MenuAction.Field, t('WORD_EDITOR_INSERT_SIGNATURE_FIELD'), 'signature', { disabled: !ctx.canPlaceFields, testId: 'menu-insert-field' })]
      : []),
    menuItem(MenuAction.PageField, t('WORD_EDITOR_INSERT_PAGE_NUMBER'), 'page', { disabled: !edit, testId: 'menu-page-field' }),
    menuItem(MenuAction.SaveToGallery, t('WORD_EDITOR_GALLERY_SAVE_SELECTION'), 'quickParts', { disabled: ed.collapsed, testId: 'menu-save-gallery' }),
    menuItem(MenuAction.Painter, t('WORD_EDITOR_PAINTER'), 'brush', { disabled: !edit, testId: 'menu-painter-text' }),
    ...(!ed.collapsed ? [menuItem(MenuAction.Redact, t('WORD_EDITOR_REDACT_MENU'), 'lock', { disabled: !edit, testId: 'menu-redact' })] : []),
    menuItem(MenuAction.Tabs, t('WORD_EDITOR_TABS_MENU'), 'lineSpacing', { disabled: !edit, testId: 'menu-tabs' }),
    menuItem(MenuAction.Language, t('WORD_EDITOR_LANGUAGE_MENU'), 'globe', { disabled: !edit, testId: 'menu-language' }),
    ...(ed.controlAt()
      ? [menuItem(MenuAction.ControlProperties, t('WORD_EDITOR_CONTROL_PROPERTIES_MENU'), 'settings', { disabled: !edit, testId: 'menu-control-properties' })]
      : []),
    ...formItems(ed, edit, t),
    ...(!ed.cellAt() && edit && !ed.collapsed && !ed.story && ed.textToTableSource()
      ? [menuItem(MenuPrefix.Table + TableAction.TextToTable, t('WORD_EDITOR_TEXT_TO_TABLE'), 'table', { testId: 'menu-text-to-table' })]
      : []),
  ];
}

/** Breaks, sections and the page commands, gathered under the page number. */
function pageSubmenu(ctx: TextMenuContext, t: Translate): MenuItem {
  const page = (a: PageAction, label: string, icon: MenuItem['icon'], more: Partial<MenuItem> = {}) => menuItem(MenuPrefix.Page + a, t(label), icon, more);
  return menuItem('sub-page', t('WORD_EDITOR_PAGE_HEADING', { n: ctx.page }), 'page', {
    testId: 'menu-page',
    submenu: [
      page(PageAction.Break, 'WORD_EDITOR_PAGE_BREAK', 'breakPage', { testId: 'menu-page-break' }),
      page(PageAction.Blank, 'WORD_EDITOR_BLANK_PAGE_HERE', 'filePlus'),
      page(PageAction.SectionNext, 'WORD_EDITOR_SECTION_NEXT_OPTION', 'breakPage'),
      page(PageAction.SectionContinuous, 'WORD_EDITOR_SECTION_CONTINUOUS_OPTION', 'breakPage'),
      page(PageAction.SectionEven, 'WORD_EDITOR_SECTION_EVEN_OPTION', 'breakPage'),
      page(PageAction.SectionOdd, 'WORD_EDITOR_SECTION_ODD_OPTION', 'breakPage'),
      page(PageAction.Duplicate, 'WORD_EDITOR_DUPLICATE_PAGE', 'copy'),
      page(PageAction.Delete, 'WORD_EDITOR_DELETE_PAGE', 'trash', { danger: true }),
      page(PageAction.Setup, 'WORD_EDITOR_PAGE_SETUP_OPTION', 'page', { testId: 'menu-page-setup' }),
    ],
  });
}

/** The word around the caret, or null between words. */
export function wordAtCaret(ed: Editor): WordAt | null {
  const pos = ed.sel.focus;
  const p = ed.para(pos.pid);
  const [a, b] = ed.wordRange(p, pos.off);
  if (b <= a) return null;
  return { text: paragraphText(p).slice(a, b), para: p, start: a, end: b };
}

/** Every item of a menu, with the items of its rows and submenus, in order. */
export function flatMenu(items: MenuItem[]): MenuItem[] {
  return items.flatMap(i => [i, ...flatMenu(i.children ?? []), ...flatMenu(i.submenu ?? [])]);
}

export { fieldMenu, objectMenu } from './object-menus';
