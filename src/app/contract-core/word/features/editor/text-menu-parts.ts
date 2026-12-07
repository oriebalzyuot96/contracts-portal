/** The groups of Word's text context menu, each built from what the caret sits in. */
import type { Editor } from '../../engine/editor';
import { synonymsOf } from '../../engine/thesaurus';
import { attr, child } from '../../engine/xml';
import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { ListGallery } from '../../core/enums/styles.enum';
import { revisionLabelKey } from '../../shared/pipes/revision-label.pipe';
import { MenuItem, MenuItemKind } from '../../shared/ui/context-menu/context-menu.types';
import { IconNameRef } from '../../shared/ui/icon/icon-name.enum';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';
import { TextMenuContext } from './models/editor.model';
import { Translate } from './types/editor.types';
import { heading, sep } from './menu-items.util';

/** Search names at most this many characters of the selection, as Word does. */
const SEARCH_LABEL_MAX = 24;
const SYNONYMS_MAX = 8;
const STYLES_MAX = 10;

export const menuItem = (id: string, label: string, icon?: IconNameRef, more: Partial<MenuItem> = {}): MenuItem => ({ id, label, icon, ...more });

/** The list kind of the paragraph at the caret, or null outside lists. */
export function listKindOf(ed: Editor): 'bullet' | 'number' | null {
  const pPr = ed.currentPara().pPr;
  const own = child(child(pPr, 'numPr'), 'numId');
  const styled = ed.doc.styles.para(pPr);
  const id = own ? attr(own, 'val') : styled.numId;
  if (!id || id === '0') return null;
  const ilvl = Number(attr(child(child(pPr, 'numPr'), 'ilvl'), 'val') ?? styled.ilvl ?? 0);
  return ed.doc.numbering.level(id, ilvl)?.numFmt === 'bullet' ? 'bullet' : 'number';
}

const listKindAt = (ctx: TextMenuContext) => listKindOf(ctx.editor);

/** Suggestions first, in bold as Word shows them, then Ignore All and Add to Dictionary. */
export function spellingItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const m = ctx.misspelled;
  if (!m) return [];
  const items: MenuItem[] = [heading('h-spell', t('WORD_EDITOR_SPELL_WORD', { word: m.word }))];
  if (!m.ideas.length) items.push(menuItem('none', t('WORD_EDITOR_NO_SUGGESTIONS'), undefined, { disabled: true }));
  for (const w of m.ideas)
    items.push(menuItem(MenuPrefix.Spell + w, w, 'spell', { disabled: !ctx.canEdit, testId: 'menu-suggestion' }));
  items.push(
    menuItem(MenuAction.Ignore, t('WORD_EDITOR_MENU_IGNORE_ALL'), 'x', { testId: 'menu-ignore' }),
    menuItem(MenuAction.AddDictionary, t('WORD_EDITOR_ADD_TO_DICTIONARY'), 'plus', { testId: 'menu-add-dictionary' }),
    sep('s-spell')
  );
  return items;
}

/** Accept or reject the tracked change under the caret. */
export function revisionItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const ed = ctx.editor;
  const at = ed.sel.focus;
  const revision = ed.story ? null : ctx.revisions.find(r => r.para?.id === at.pid && r.start <= at.off && at.off <= r.end && r.end > r.start);
  if (!revision || !ctx.canResolve) return [];
  return [
    heading('h-rev', t('WORD_EDITOR_REV_HEADING', { label: t(revisionLabelKey(revision.type)), author: revision.author })),
    menuItem(MenuPrefix.Accept + revision.key, t('WORD_EDITOR_ACCEPT_CHANGE'), 'check', { testId: 'menu-accept' }),
    menuItem(MenuPrefix.Reject + revision.key, t('WORD_EDITOR_REJECT_CHANGE'), 'x', { testId: 'menu-reject' }),
    sep('s-rev'),
  ];
}

/** Reply, resolve (or reopen) and delete the comment whose text holds the caret. */
export function commentItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const c = ctx.comment;
  if (!c) return [];
  return [
    menuItem(MenuAction.CommentReply, t('WORD_EDITOR_MENU_COMMENT_REPLY'), 'reply', { disabled: !ctx.canComment, testId: 'menu-comment-reply' }),
    menuItem(MenuAction.CommentResolve, t(c.resolved ? 'WORD_EDITOR_MENU_COMMENT_REOPEN' : 'WORD_EDITOR_MENU_COMMENT_RESOLVE'), c.resolved ? 'reopen' : 'check', {
      disabled: !ctx.canComment,
      testId: 'menu-comment-resolve',
    }),
    menuItem(MenuAction.CommentDelete, t('WORD_EDITOR_MENU_COMMENT_DELETE'), 'trash', { disabled: !c.mine, testId: 'menu-comment-delete' }),
    sep('s-comment'),
  ];
}

/** Update Field, Edit Field and Toggle Field Codes for the document field at the caret. */
export function fieldItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  if (!ctx.field) return [];
  return [
    menuItem(MenuAction.FieldUpdate, t('WORD_EDITOR_MENU_FIELD_UPDATE'), 'reopen', { disabled: !ctx.canEdit, testId: 'menu-field-update' }),
    menuItem(MenuAction.FieldEdit, t('WORD_EDITOR_MENU_FIELD_EDIT'), 'braces', { disabled: !ctx.canEdit, testId: 'menu-field-edit' }),
    menuItem(MenuAction.FieldCodes, t('WORD_EDITOR_MENU_FIELD_CODES'), 'braces', { testId: 'menu-field-codes' }),
    sep('s-field'),
  ];
}

/** Edit, Open, Copy and Remove for the hyperlink at the caret. */
export function hyperlinkItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  if (!ctx.editor.linkAt()) return [];
  const edit = ctx.canEdit;
  return [
    menuItem(MenuAction.LinkEdit, t('WORD_EDITOR_MENU_LINK_EDIT'), 'link', { disabled: !edit, testId: 'menu-link-edit' }),
    menuItem(MenuAction.LinkOpen, t('WORD_EDITOR_LINK_OPEN'), 'link', { testId: 'menu-link-open' }),
    menuItem(MenuAction.LinkCopy, t('WORD_EDITOR_LINK_COPY'), 'copy', { testId: 'menu-link-copy' }),
    menuItem(MenuAction.LinkRemove, t('WORD_EDITOR_LINK_REMOVE'), 'x', { disabled: !edit, testId: 'menu-link-remove' }),
    sep('s-link'),
  ];
}

/** Cut, Copy, and Word's Paste Options row: keep source formatting, merge formatting, keep text only. */
export function clipboardItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const { editor: ed, canEdit: edit } = ctx;
  return [
    menuItem(MenuAction.Cut, t('WORD_EDITOR_CUT'), 'cut', { disabled: !edit || ed.collapsed, testId: 'menu-cut' }),
    menuItem(MenuAction.CopyText, t('WORD_EDITOR_COPY'), 'copy', { disabled: ed.collapsed, testId: 'menu-copy-text' }),
    heading('h-paste', t('WORD_EDITOR_PASTE_OPTIONS')),
    {
      id: 'paste-options',
      label: t('WORD_EDITOR_PASTE_OPTIONS'),
      kind: MenuItemKind.Icons,
      children: [
        menuItem(MenuAction.PasteText, t('WORD_EDITOR_PASTE_KEEP_SOURCE'), 'paste', { disabled: !edit, testId: 'menu-paste-text' }),
        menuItem(MenuAction.PasteMerge, t('WORD_EDITOR_MENU_PASTE_MERGE'), 'brush', { disabled: !edit, testId: 'menu-paste-merge' }),
        menuItem(MenuAction.PastePlain, t('WORD_EDITOR_PASTE_TEXT_ONLY'), 'text', { disabled: !edit, testId: 'menu-paste-plain' }),
      ],
    },
    menuItem(MenuAction.PasteSpecial, t('WORD_EDITOR_PASTE_SPECIAL_MENU'), 'paste', { disabled: !edit, testId: 'menu-paste-special' }),
  ];
}

const galleryItems = (gallery: ListGallery, options: DropdownOption[] | undefined, inKind: boolean, edit: boolean, t: Translate): MenuItem[] => [
  ...(inKind ? [menuItem(MenuPrefix.List + gallery + ':none', t('WORD_EDITOR_MENU_LIST_NONE'), 'x', { disabled: !edit, testId: `menu-${gallery}-none` })] : []),
  ...(options ?? []).map(o => menuItem(MenuPrefix.List + gallery + ':' + o.value, o.label, o.icon, { disabled: !edit, testId: o.testId ? 'menu-' + o.testId : undefined })),
];

/** Font, Paragraph, then Bullets, Numbering and Styles, each a submenu as in Word. */
export function formatItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const edit = ctx.canEdit;
  const kind = listKindAt(ctx);
  const styles = (ctx.styles ?? []).slice(0, STYLES_MAX);
  return [
    ...(ctx.character ? [menuItem(MenuAction.Character, t('WORD_EDITOR_CHAR_MENU'), 'text', { disabled: !edit, testId: 'menu-character' })] : []),
    menuItem(MenuAction.Paragraph, t('WORD_EDITOR_PARAGRAPH_MENU'), 'lineSpacing', { disabled: !edit, testId: 'menu-paragraph' }),
    menuItem('sub-bullets', t('WORD_EDITOR_BULLETS'), 'listBullet', {
      disabled: !edit,
      testId: 'menu-bullets',
      submenu: galleryItems(ListGallery.Bullet, ctx.bullets, kind === 'bullet', edit, t),
    }),
    menuItem('sub-numbering', t('WORD_EDITOR_NUMBERS'), 'listNumber', {
      disabled: !edit,
      testId: 'menu-numbering',
      submenu: galleryItems(ListGallery.Number, ctx.numbering, kind === 'number', edit, t),
    }),
    menuItem('sub-styles', t('WORD_EDITOR_STYLES'), 'styleSet', {
      disabled: !edit,
      testId: 'menu-styles',
      submenu: [
        ...styles.map(s => menuItem(MenuPrefix.Style + s.value, s.label, undefined, { checked: s.value === ctx.currentStyle, testId: 'menu-style-' + s.value })),
        sep('s-styles'),
        menuItem(MenuAction.NewStyle, t('WORD_EDITOR_STYLE_NEW'), 'plus', { testId: 'menu-style-new' }),
        menuItem(MenuAction.StylesPane, t('WORD_EDITOR_STYLE_MANAGE'), 'settings', { testId: 'menu-styles-pane' }),
      ],
    }),
  ];
}

/** Restart at 1, Continue Numbering, Set Numbering Value, Adjust List Indents and the indent steps. */
export function listItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const kind = listKindAt(ctx);
  if (!kind) return [];
  const edit = ctx.canEdit;
  const numbered = kind === 'number';
  return [
    sep('s-list'),
    ...(numbered
      ? [
          menuItem(MenuAction.ListRestart, t('WORD_EDITOR_MENU_RESTART_AT_1'), 'listNumber', { disabled: !edit, testId: 'menu-list-restart' }),
          menuItem(MenuAction.ListContinue, t('WORD_EDITOR_LIST_CONTINUE'), 'listNumber', { disabled: !edit, testId: 'menu-list-continue' }),
          menuItem(MenuAction.ListSetValue, t('WORD_EDITOR_LIST_SET_VALUE'), 'listNumber', { disabled: !edit, testId: 'menu-list-set-value' }),
        ]
      : []),
    menuItem(MenuAction.ListIndents, t('WORD_EDITOR_MENU_LIST_INDENTS'), 'lineSpacing', { disabled: !edit, testId: 'menu-list-indents' }),
    menuItem(MenuAction.IndentLess, t('WORD_EDITOR_SHORTCUT_OUTDENT'), 'left', { disabled: !edit, testId: 'menu-indent-less' }),
    menuItem(MenuAction.IndentMore, t('WORD_EDITOR_SHORTCUT_INDENT'), 'right', { disabled: !edit, testId: 'menu-indent-more' }),
  ];
}

/** Search for the selection or the word, Synonyms, and Select Text with Similar Formatting. */
export function lookupItems(ctx: TextMenuContext, t: Translate, word: string): MenuItem[] {
  const ed = ctx.editor;
  const text = (ed.collapsed ? word : ed.selectedText()).trim().replace(/\s+/g, ' ');
  const short = text.length > SEARCH_LABEL_MAX ? text.slice(0, SEARCH_LABEL_MAX) + '…' : text;
  const target = ed.thesaurusTarget();
  const synonyms = target ? synonymsOf(target.text).slice(0, SYNONYMS_MAX) : [];
  return [
    menuItem(MenuAction.Search, short ? t('WORD_EDITOR_MENU_SEARCH', { text: short }) : t('WORD_EDITOR_FIND_REPLACE'), 'search', { testId: 'menu-search' }),
    ...(synonyms.length
      ? [
          menuItem('sub-synonyms', t('WORD_EDITOR_MENU_SYNONYMS'), 'text', {
            disabled: !ctx.canEdit,
            testId: 'menu-synonyms-sub',
            submenu: [
              ...synonyms.map(s => menuItem(MenuPrefix.Spell + s, s, undefined, { testId: 'menu-synonym' })),
              sep('s-syn'),
              menuItem(MenuAction.Synonyms, t('WORD_EDITOR_THESAURUS_MENU'), 'text', { testId: 'menu-synonyms' }),
            ],
          }),
        ]
      : []),
    menuItem(MenuAction.SelectSimilar, t('WORD_EDITOR_MENU_SELECT_SIMILAR'), 'brush', { testId: 'menu-select-similar' }),
  ];
}

/** Link (insert, bookmark, cross-reference) when the caret is not on a link, then New Comment. */
export function insertItems(ctx: TextMenuContext, t: Translate): MenuItem[] {
  const edit = ctx.canEdit;
  const body = !ctx.editor.story;
  return [
    ...(ctx.editor.linkAt()
      ? []
      : [
          menuItem('sub-link', t('WORD_EDITOR_LINK'), 'link', {
            disabled: !edit,
            testId: 'menu-link',
            submenu: [
              menuItem(MenuAction.LinkInsert, t('WORD_EDITOR_MENU_LINK_INSERT'), 'link', { testId: 'menu-link-insert' }),
              menuItem(MenuAction.Bookmark, t('WORD_EDITOR_BOOKMARK_MENU'), 'bookmark', { disabled: !body, testId: 'menu-bookmark' }),
              menuItem(MenuAction.CrossReference, t('WORD_EDITOR_CROSSREF_MENU'), 'bookmark', { disabled: !body, testId: 'menu-crossref' }),
            ],
          }),
        ]),
    menuItem(MenuAction.Comment, t('WORD_EDITOR_COMMENT_ADD'), 'commentPlus', { disabled: !ctx.canComment, testId: 'menu-add-comment' }),
  ];
}
