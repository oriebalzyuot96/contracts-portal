import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { PageAction, PagePart } from '../../core/enums/editor-action.enum';
import { MenuItem } from '../../shared/ui/context-menu/context-menu.types';
import { TextMenuContext } from './models/editor.model';
import { Translate } from './types/editor.types';
import { sep, heading } from './menu-items.util';

/** Edit Header or Edit Footer, as Word offers on the header or footer strip of the page. */
function partItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  if (!ctx.zone) return [];
  const header = ctx.zone === PagePart.Header;
  return [
    {
      id: header ? MenuAction.EditHeader : MenuAction.EditFooter,
      label: t(header ? 'WORD_EDITOR_EDIT_HEADER_TITLE' : 'WORD_EDITOR_EDIT_FOOTER_TITLE'),
      icon: header ? 'header' : 'footer',
      disabled: !ctx.canEdit,
      testId: header ? 'menu-edit-header' : 'menu-edit-footer',
    },
    sep('s-part'),
  ];
}

/** Right click on the page margin: the header or footer there, page setup, a comment at the nearest spot and the page actions. */
export function marginMenu(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const edit = ctx.canEdit;
  return [
    ...partItems(ctx, t),
    heading('h-page', t('WORD_EDITOR_PAGE_HEADING', { n: ctx.page })),
    {
      id: MenuPrefix.Page + PageAction.Setup,
      label: t('WORD_EDITOR_PAGE_SETUP_OPTION'),
      icon: 'page',
      disabled: !edit,
      testId: 'menu-page-setup',
    },
    {
      id: MenuAction.Comment,
      label: t('WORD_EDITOR_COMMENT_ADD'),
      icon: 'commentPlus',
      disabled: !ctx.canComment,
      testId: 'menu-add-comment',
    },
    sep('s1'),
    {
      id: MenuPrefix.Page + PageAction.Break,
      label: t('WORD_EDITOR_PAGE_BREAK'),
      icon: 'breakPage',
      disabled: !edit,
    },
    {
      id: MenuPrefix.Page + PageAction.Blank,
      label: t('WORD_EDITOR_BLANK_PAGE_HERE'),
      icon: 'filePlus',
      disabled: !edit,
    },
  ];
}
