import { ContractAction, ReferenceAction } from '../../core/enums/editor-action.enum';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';
import { Translate } from './types/editor.types';
import type { ContractMenuState, ViewMenuState } from './models/editor-menu.model';
import { ViewAction } from '../../core/enums/view-action.enum';

/** The References menu: bookmarks and cross-references, captions, index, citations, then Update fields. */
export function referenceOptions(t: Translate): DropdownOption[] {
  return [
    {
      value: ReferenceAction.Bookmark,
      label: t('WORD_EDITOR_BOOKMARK_MENU'),
      icon: 'bookmark',
      testId: 'ref-bookmark',
    },
    {
      value: ReferenceAction.CrossRef,
      label: t('WORD_EDITOR_CROSSREF_MENU'),
      icon: 'link',
      testId: 'ref-crossref',
    },
    {
      value: ReferenceAction.Caption,
      label: t('WORD_EDITOR_INSERT_CAPTION'),
      icon: 'text',
      testId: 'ref-caption',
    },
    {
      value: ReferenceAction.Figures,
      label: t('WORD_EDITOR_INSERT_FIGURES'),
      icon: 'toc',
      testId: 'ref-figures',
    },
    {
      value: ReferenceAction.MarkEntry,
      label: t('WORD_EDITOR_MARK_ENTRY'),
      icon: 'pen',
      testId: 'ref-mark-entry',
    },
    {
      value: ReferenceAction.Index,
      label: t('WORD_EDITOR_INSERT_INDEX'),
      icon: 'listBullet',
      testId: 'ref-index',
    },
    {
      value: ReferenceAction.UpdateIndex,
      label: t('WORD_EDITOR_UPDATE_INDEX'),
      icon: 'redo',
      testId: 'ref-update-index',
    },
    {
      value: ReferenceAction.Sources,
      label: t('WORD_EDITOR_SOURCES_MANAGE'),
      icon: 'layers',
      testId: 'ref-sources',
    },
    {
      value: ReferenceAction.Citation,
      label: t('WORD_EDITOR_INSERT_CITATION'),
      icon: 'comment',
      testId: 'ref-citation',
    },
    {
      value: ReferenceAction.Bibliography,
      label: t('WORD_EDITOR_INSERT_BIBLIOGRAPHY'),
      icon: 'listNumber',
      testId: 'ref-bibliography',
    },
    {
      value: ReferenceAction.Placeholder,
      label: t('WORD_EDITOR_CITATION_PLACEHOLDER'),
      icon: 'comment',
      testId: 'ref-placeholder',
    },
    {
      value: ReferenceAction.MarkCitation,
      label: t('WORD_EDITOR_MARK_CITATION'),
      icon: 'pen',
      testId: 'ref-mark-citation',
    },
    {
      value: ReferenceAction.Authorities,
      label: t('WORD_EDITOR_INSERT_AUTHORITIES'),
      icon: 'listNumber',
      testId: 'ref-authorities',
    },
    {
      value: ReferenceAction.UpdateAuthorities,
      label: t('WORD_EDITOR_UPDATE_AUTHORITIES'),
      icon: 'redo',
      testId: 'ref-update-authorities',
    },
    {
      value: ReferenceAction.NoteSettings,
      label: t('WORD_EDITOR_NOTE_SETTINGS_MENU'),
      icon: 'comment',
      testId: 'ref-note-settings',
    },
    {
      value: ReferenceAction.NextFootnote,
      label: t('WORD_EDITOR_NEXT_FOOTNOTE'),
      icon: 'footnote',
      testId: 'ref-next-footnote',
    },
    {
      value: ReferenceAction.PreviousFootnote,
      label: t('WORD_EDITOR_PREVIOUS_FOOTNOTE'),
      icon: 'footnote',
      testId: 'ref-previous-footnote',
    },
    {
      value: ReferenceAction.NextEndnote,
      label: t('WORD_EDITOR_NEXT_ENDNOTE'),
      icon: 'endnote',
      testId: 'ref-next-endnote',
    },
    {
      value: ReferenceAction.ShowNotes,
      label: t('WORD_EDITOR_SHOW_NOTES'),
      icon: 'footnote',
      testId: 'ref-show-notes',
    },
    {
      value: ReferenceAction.Update,
      label: t('WORD_EDITOR_UPDATE_FIELDS'),
      icon: 'redo',
      testId: 'ref-update',
      shortcut: 'F9',
    },
  ];
}

/** The View menu: read mode, focus mode, the layouts and outline view, zoom, page movement, what shows on the page, and split window. */
export function viewOptions(
  t: Translate,
  split: boolean,
  tight = false,
  bounds = false,
  fields = false,
  more: Partial<ViewMenuState> = {}
): DropdownOption[] {
  return [
    { value: 'read', label: t('WORD_EDITOR_VIEW_READ'), icon: 'readMode', testId: 'view-read' },
    { value: 'focus', label: t('WORD_EDITOR_VIEW_FOCUS'), icon: 'expand', testId: 'view-focus' },
    { value: 'print', label: t('WORD_EDITOR_VIEW_PRINT'), icon: 'page', testId: 'view-print' },
    { value: 'web', label: t('WORD_EDITOR_VIEW_WEB'), icon: 'globe', testId: 'view-web' },
    { value: 'draft', label: t('WORD_EDITOR_VIEW_DRAFT'), icon: 'draftView', testId: 'view-draft' },
    { value: ViewAction.Outline, label: t('WORD_EDITOR_VIEW_OUTLINE'), icon: 'outline', testId: 'view-outline' },
    { value: 'one', label: t('WORD_EDITOR_VIEW_ONE_PAGE'), icon: 'fit', testId: 'view-one-page' },
    {
      value: 'multi',
      label: t('WORD_EDITOR_VIEW_MULTI_PAGE_N', { n: more.multiCount ?? 2 }),
      icon: 'multiPage',
      testId: 'view-multi-page',
    },
    { value: 'book', label: t('WORD_EDITOR_VIEW_BOOK'), icon: 'multiPage', testId: 'view-book' },
    {
      value: 'width',
      label: t('WORD_EDITOR_VIEW_PAGE_WIDTH'),
      icon: 'fitWidth',
      testId: 'view-page-width',
    },
    { value: ViewAction.Zoom100, label: t('WORD_EDITOR_VIEW_ZOOM_100'), icon: 'fit', testId: 'view-zoom-100' },
    { value: ViewAction.Zoom, label: t('WORD_EDITOR_VIEW_ZOOM_DIALOG'), icon: 'search', testId: 'view-zoom' },
    {
      value: ViewAction.Movement,
      label: t(more.sideToSide ? 'WORD_EDITOR_VIEW_MOVE_VERTICAL' : 'WORD_EDITOR_VIEW_MOVE_SIDE'),
      icon: more.sideToSide ? 'down' : 'right',
      testId: 'view-movement',
    },
    {
      value: ViewAction.Ruler,
      label: t(more.rulers ? 'WORD_EDITOR_VIEW_RULER_HIDE' : 'WORD_EDITOR_VIEW_RULER_SHOW'),
      icon: 'ruler',
      testId: 'view-ruler',
    },
    {
      value: ViewAction.Gridlines,
      label: t(more.grid ? 'WORD_EDITOR_VIEW_GRID_HIDE' : 'WORD_EDITOR_VIEW_GRID_SHOW'),
      icon: 'grid',
      testId: 'view-gridlines',
    },
    {
      value: ViewAction.Navigation,
      label: t('WORD_EDITOR_VIEW_NAV_PANE'),
      icon: 'sidebar',
      testId: 'view-navigation',
    },
    {
      value: 'tight',
      label: t(tight ? 'WORD_EDITOR_VIEW_SHOW_WHITESPACE' : 'WORD_EDITOR_VIEW_HIDE_WHITESPACE'),
      icon: 'page',
      testId: 'view-whitespace',
    },
    {
      value: 'bounds',
      label: t(bounds ? 'WORD_EDITOR_VIEW_HIDE_BOUNDARIES' : 'WORD_EDITOR_VIEW_SHOW_BOUNDARIES'),
      icon: 'page',
      testId: 'view-boundaries',
    },
    {
      value: 'fields',
      label: t(fields ? 'WORD_EDITOR_VIEW_HIDE_FIELD_SHADING' : 'WORD_EDITOR_VIEW_SHOW_FIELD_SHADING'),
      icon: 'page',
      testId: 'view-field-shading',
    },
    {
      value: 'split',
      label: t(split ? 'WORD_EDITOR_VIEW_SPLIT_REMOVE' : 'WORD_EDITOR_VIEW_SPLIT'),
      icon: 'splitView',
      testId: 'view-split',
    },
    {
      value: ViewAction.Properties,
      label: t('WORD_EDITOR_VIEW_PROPERTIES'),
      icon: 'info',
      testId: 'view-properties',
    },
  ];
}

/** The Contract tools menu: amounts in words, checks, conditional clauses, previews, bilingual layout and typing help. */
export function contractOptions(t: Translate, st: ContractMenuState): DropdownOption[] {
  const onOff = (on: boolean) => t(on ? 'WORD_EDITOR_STATE_ON' : 'WORD_EDITOR_STATE_OFF');
  return [
    {
      value: ContractAction.WordsAr,
      label: t('WORD_EDITOR_WORDS_AR'),
      icon: 'text',
      testId: 'ct-words-ar',
    },
    {
      value: ContractAction.WordsEn,
      label: t('WORD_EDITOR_WORDS_EN'),
      icon: 'text',
      testId: 'ct-words-en',
    },
    {
      value: ContractAction.WordsArLinked,
      label: t('WORD_EDITOR_WORDS_AR_LINKED'),
      icon: 'link',
      testId: 'ct-words-ar-linked',
    },
    {
      value: ContractAction.WordsEnLinked,
      label: t('WORD_EDITOR_WORDS_EN_LINKED'),
      icon: 'link',
      testId: 'ct-words-en-linked',
    },
    {
      value: ContractAction.UpdateAmounts,
      label: t('WORD_EDITOR_UPDATE_FIELDS'),
      icon: 'redo',
      testId: 'ct-update',
      shortcut: 'F9',
    },
    {
      value: ContractAction.Check,
      label: t('WORD_EDITOR_TEMPLATE_CHECK'),
      icon: 'check',
      testId: 'ct-check',
    },
    {
      value: ContractAction.Condition,
      label: t('WORD_EDITOR_CONDITION_MENU'),
      icon: 'braces',
      testId: 'ct-condition',
    },
    {
      value: ContractAction.RemoveCondition,
      label: t('WORD_EDITOR_CONDITION_REMOVE'),
      icon: 'x',
      testId: 'ct-condition-remove',
    },
    {
      value: ContractAction.PreviewRules,
      label:
        st.previewing === 'rules' ? t('WORD_EDITOR_PREVIEW_CLOSE') : t('WORD_EDITOR_PREVIEW_RULES'),
      icon: 'eye',
      testId: 'ct-preview-rules',
    },
    {
      value: ContractAction.GenerateRules,
      label: t('WORD_EDITOR_GENERATE_RULES'),
      icon: 'sparkles',
      testId: 'ct-generate',
    },
    {
      value: ContractAction.FillPreview,
      label:
        st.previewing === 'fill' ? t('WORD_EDITOR_PREVIEW_CLOSE') : t('WORD_EDITOR_FILL_PREVIEW'),
      icon: 'eye',
      testId: 'ct-fill-preview',
    },
    {
      value: ContractAction.MailMerge,
      label: t('WORD_EDITOR_MERGE_MENU'),
      icon: 'mail',
      testId: 'ct-mail-merge',
    },
    {
      value: ContractAction.SaveTypes,
      label: t('WORD_EDITOR_SAVE_TYPES_SERVER'),
      icon: 'upload',
      testId: 'ct-save-types',
    },
    {
      value: ContractAction.Bilingual,
      label: t('WORD_EDITOR_BILINGUAL_LAYOUT'),
      icon: 'table',
      testId: 'ct-bilingual',
    },
    {
      value: ContractAction.BilingualMode,
      label: `${t('WORD_EDITOR_BILINGUAL_MODE')}: ${onOff(st.bilingualMode)}`,
      icon: 'direction',
      testId: 'ct-bilingual-mode',
    },
    {
      value: ContractAction.Completion,
      label: `${t('WORD_EDITOR_COMPLETION')}: ${onOff(st.completion)}`,
      icon: 'keyboard',
      testId: 'ct-completion',
    },
    {
      value: ContractAction.Suggestions,
      label: `${t('WORD_EDITOR_SUGGESTIONS')}: ${onOff(st.suggestions)}`,
      icon: 'info',
      testId: 'ct-suggestions',
    },
  ];
}
