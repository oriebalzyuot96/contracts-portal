import { COMMAND_DEFS } from '../../../core/services/command-registry/constants/command-defs.constants';
import { CommentFilter } from '../../../core/enums/comment-filter.enum';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { EditorMode } from '../../../core/enums/editor-mode.enum';
import { FieldsTab } from '../../../core/enums/fields-tab.enum';
import { IconName } from '../../../shared/ui/icon/icon-name.enum';
import { ModeOption } from '../models/editor.model';
import { ProtectionKind } from '../../../engine/protection';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { TranslationKey } from '../../../core/i18n/translation-key';

export const MODES: readonly ModeOption[] = [
  {
    id: EditorMode.Edit,
    label: 'WORD_EDITOR_MODE_EDIT',
    title: 'WORD_EDITOR_MODE_EDIT_TITLE',
    icon: IconName.Pen,
  },
  {
    id: EditorMode.Suggest,
    label: 'WORD_EDITOR_MODE_SUGGEST',
    title: 'WORD_EDITOR_MODE_SUGGEST_TITLE',
    icon: IconName.Track,
  },
  {
    id: EditorMode.Approve,
    label: 'WORD_EDITOR_MODE_APPROVE',
    title: 'WORD_EDITOR_MODE_APPROVE_TITLE',
    icon: IconName.Review,
  },
  {
    id: EditorMode.Comment,
    label: 'WORD_EDITOR_COMMENT',
    title: 'WORD_EDITOR_MODE_COMMENT_TITLE',
    icon: IconName.Comment,
  },
  {
    id: EditorMode.Sign,
    label: 'WORD_EDITOR_MODE_SIGN',
    title: 'WORD_EDITOR_MODE_SIGN_TITLE',
    icon: IconName.Signature,
  },
  {
    id: EditorMode.Review,
    label: 'WORD_EDITOR_MODE_REVIEW',
    title: 'WORD_EDITOR_MODE_REVIEW_TITLE',
    icon: IconName.Check,
  },
  {
    id: EditorMode.View,
    label: 'WORD_EDITOR_MODE_VIEW',
    title: 'WORD_EDITOR_MODE_VIEW_TITLE',
    icon: IconName.Eye,
  },
];

/** Word's restrictions as offered in the restrict editing dialog, and their names. */
export const PROTECTION_KINDS: readonly ProtectionKind[] = [
  ProtectionKind.ReadOnly,
  ProtectionKind.Comments,
  ProtectionKind.TrackedChanges,
  ProtectionKind.Forms,
];

export const PROTECTION_LABELS: Record<ProtectionKind, TranslationKey> = {
  none: 'WORD_EDITOR_PROTECT_NONE',
  readOnly: 'WORD_EDITOR_PROTECT_READ_ONLY',
  comments: 'WORD_EDITOR_PROTECT_COMMENTS',
  trackedChanges: 'WORD_EDITOR_PROTECT_TRACKED',
  forms: 'WORD_EDITOR_PROTECT_FORMS',
};

/** Tip shown when switching into a mode; edit, sign and check have none. */
export const MODE_TIPS: Partial<Record<EditorMode, TranslationKey>> = {
  [EditorMode.Suggest]: 'WORD_EDITOR_TIP_SUGGEST',
  [EditorMode.Approve]: 'WORD_EDITOR_TIP_APPROVE',
  [EditorMode.Comment]: 'WORD_EDITOR_TIP_COMMENT',
  [EditorMode.View]: 'WORD_EDITOR_TIP_VIEW',
};

export const SIZE_OPTIONS: DropdownOption<number>[] = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36,
].map(s => ({ value: s, label: String(s) }));

/** Filters of the comments panel. */
export const COMMENT_FILTERS: readonly { value: CommentFilter; label: TranslationKey }[] = [
  { value: CommentFilter.All, label: 'WORD_EDITOR_COMMENT_FILTER_ALL' },
  { value: CommentFilter.Open, label: 'WORD_EDITOR_COMMENT_FILTER_OPEN' },
  { value: CommentFilter.Resolved, label: 'WORD_EDITOR_COMMENT_FILTER_RESOLVED' },
  { value: CommentFilter.Mine, label: 'WORD_EDITOR_COMMENT_FILTER_MINE' },
  { value: CommentFilter.Mentions, label: 'WORD_EDITOR_COMMENT_FILTER_MENTIONS' },
];

/** Every keyboard shortcut, for the shortcuts help, from the one command list. Cmd replaces Ctrl on a Mac. */
export const SHORTCUTS: readonly { keys: string; label: TranslationKey }[] = COMMAND_DEFS.filter(
  d => d.keys
).map(d => ({ keys: d.keys!, label: d.label }));

/** Titles of the phone sheets of the fields panel. */
export const FIELDS_SHEET_LABELS: Record<FieldsTab, TranslationKey> = {
  [FieldsTab.Palette]: 'WORD_EDITOR_PALETTE',
  [FieldsTab.Inspector]: 'WORD_EDITOR_INSPECTOR',
  [FieldsTab.List]: 'WORD_EDITOR_FIELDS',
};

/** Names of the side panels, for their phone sheets. */
export const SIDE_LABELS: Record<SidePanel, TranslationKey> = {
  [SidePanel.Placeholders]: 'WORD_EDITOR_TEXT_FIELDS',
  [SidePanel.Find]: 'WORD_EDITOR_FIND_REPLACE',
  [SidePanel.Review]: 'WORD_EDITOR_REVIEW_COMMENTS',
  [SidePanel.Comments]: 'WORD_EDITOR_COMMENTS',
  [SidePanel.Versions]: 'WORD_EDITOR_VERSION_HISTORY',
  [SidePanel.Signatures]: 'WORD_EDITOR_SIGNATURE_FIELDS',
  [SidePanel.Styles]: 'WORD_EDITOR_STYLES',
  [SidePanel.Outline]: 'WORD_EDITOR_NAVIGATION',
  [SidePanel.Accessibility]: 'WORD_EDITOR_ACCESSIBILITY',
  [SidePanel.Gallery]: 'WORD_EDITOR_GALLERY',
  [SidePanel.TemplateCheck]: 'WORD_EDITOR_TEMPLATE_CHECK',
  [SidePanel.Shortcuts]: 'WORD_EDITOR_SHORTCUTS_TITLE',
  [SidePanel.ClauseLibrary]: 'WORD_EDITOR_CLAUSE_LIBRARY',
  [SidePanel.Properties]: 'WORD_EDITOR_PROPERTIES_DECK',
};
