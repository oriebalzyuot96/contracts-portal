import { FormatState } from '../../../models/editor.models';
import { ParagraphAlign } from '../../../enums/editor-action.enum';
import { RemovedKind } from '../../../../engine/editor.enum';
import { TranslationKey } from '../../../i18n/translation-key';
import { EditorMode } from '../../../enums/editor-mode.enum';

/** The name of each mode as the toolbar shows it, for notices that say which mode refuses a change. */
export const MODE_LABEL_KEYS: Record<EditorMode, TranslationKey> = {
  [EditorMode.Edit]: 'WORD_EDITOR_MODE_EDIT',
  [EditorMode.Suggest]: 'WORD_EDITOR_MODE_SUGGEST',
  [EditorMode.Approve]: 'WORD_EDITOR_MODE_APPROVE',
  [EditorMode.Comment]: 'WORD_EDITOR_COMMENT',
  [EditorMode.Sign]: 'WORD_EDITOR_MODE_SIGN',
  [EditorMode.Review]: 'WORD_EDITOR_MODE_REVIEW',
  [EditorMode.View]: 'WORD_EDITOR_MODE_VIEW',
};

export const STATS_DELAY_MS = 150;

import { LARGE_DOC_PAGES as HUGE_DEFER_PAGES } from '../../../../../shared/doc-scale.constants';

/** From this many pages, the lists derived from the whole body wait until typing pauses. */
export const LARGE_DOC_PAGES = HUGE_DEFER_PAGES;

export const DERIVED_DELAY_MS = 120;

/** A document whose derived lists took longer than this to build refreshes them once typing pauses, whatever its length. */
export const DERIVED_SYNC_BUDGET_MS = 4;

/**
 * Work redone after edits (statistics, derived lists) waits for a pause in typing at least this many
 * times longer than it last took, so a long document is not rescanned between keystrokes.
 */
export const QUIET_FACTOR = 8;

export const DEFAULT_COLOR = '#000000';

export const TWIPS_PER_LINE = 240;

/** Fonts offered before any document adds its own. */
export const BASE_FONTS = [
  'Arial',
  'Calibri',
  'Times New Roman',
  'Tahoma',
  'Traditional Arabic',
  'Simplified Arabic',
  'Sakkal Majalla',
  'Dubai',
];

/** The notice for each kind of deletion the editor reports; several fields have their own. */
export const REMOVED_KEYS: Record<RemovedKind, TranslationKey> = {
  field: 'WORD_EDITOR_MSG_FIELD_DELETED',
  comment: 'WORD_EDITOR_MSG_COMMENT_DELETED',
  reply: 'WORD_EDITOR_MSG_REPLY_DELETED',
  object: 'WORD_EDITOR_MSG_OBJECT_DELETED',
  page: 'WORD_EDITOR_MSG_PAGE_DELETED',
  accepted: 'WORD_EDITOR_MSG_CHANGE_ACCEPTED',
  rejected: 'WORD_EDITOR_MSG_CHANGE_REJECTED',
};

/** The toolbar's formatting before a document opens. */
export const DEFAULT_FORMAT: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  highlight: null,
  font: '',
  size: 11,
  color: DEFAULT_COLOR,
  style: '',
  align: ParagraphAlign.Start,
  rtl: false,
  line: 1,
  bullet: false,
  number: false,
};
