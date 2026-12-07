import { NavKind } from '../../../../engine/navigator';
import { TranslationKey } from '../../../../core/i18n/translation-key';

/** The Navigator's choices: what each lists, the key of its name and of one entry's name. */
export const NAV_KINDS: readonly { kind: NavKind; label: TranslationKey; item: TranslationKey }[] = [
  { kind: NavKind.Headings, label: 'WORD_EDITOR_NAV_HEADINGS', item: 'WORD_EDITOR_NAV_HEADINGS' },
  { kind: NavKind.Tables, label: 'WORD_EDITOR_NAV_TABLES', item: 'WORD_EDITOR_NAV_ITEM_TABLE' },
  { kind: NavKind.Pictures, label: 'WORD_EDITOR_NAV_PICTURES', item: 'WORD_EDITOR_NAV_ITEM_PICTURE' },
  { kind: NavKind.Shapes, label: 'WORD_EDITOR_NAV_SHAPES', item: 'WORD_EDITOR_NAV_ITEM_SHAPE' },
  { kind: NavKind.Bookmarks, label: 'WORD_EDITOR_NAV_BOOKMARKS', item: 'WORD_EDITOR_NAV_ITEM_BOOKMARK' },
  { kind: NavKind.Comments, label: 'WORD_EDITOR_NAV_COMMENTS', item: 'WORD_EDITOR_NAV_ITEM_COMMENT' },
  { kind: NavKind.Notes, label: 'WORD_EDITOR_NAV_NOTES', item: 'WORD_EDITOR_NAV_ITEM_NOTE' },
  { kind: NavKind.Links, label: 'WORD_EDITOR_NAV_LINKS', item: 'WORD_EDITOR_NAV_ITEM_LINK' },
  { kind: NavKind.Fields, label: 'WORD_EDITOR_NAV_FIELDS', item: 'WORD_EDITOR_NAV_ITEM_FIELD' },
  { kind: NavKind.Sections, label: 'WORD_EDITOR_NAV_SECTIONS', item: 'WORD_EDITOR_NAV_ITEM_SECTION' },
];
