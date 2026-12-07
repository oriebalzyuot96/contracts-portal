import { FIELD_META, FieldType } from './fields';
import { t } from './i18n';

/** Words and glyphs the view draws on placed fields. The app passes translated words and icon file URLs. */
export interface FieldTexts {
  typeName(type: FieldType): string;
  /** URL of the type's icon file, or '' for none. */
  icon(type: FieldType): string;
  /** URL of the tick icon drawn in checkboxes. */
  tick: string;
  tapToFill: string;
  signHere: string;
  initialHere: string;
  stampHere: string;
  required: string;
}

export const DEFAULT_FIELD_TEXTS: FieldTexts = {
  typeName: (type) => t(FIELD_META[type].label),
  icon: () => '',
  tick: '',
  tapToFill: t('WORD_EDITOR_TAP_TO_FILL'),
  signHere: t('WORD_EDITOR_SIGN_HERE'),
  initialHere: t('WORD_EDITOR_INITIAL_HERE'),
  stampHere: t('WORD_EDITOR_STAMP_HERE'),
  required: t('WORD_EDITOR_REQUIRED'),
};
