import type { FieldTexts } from '../../engine/field-texts';
import { FIELD_ICON, FIELD_TYPE_LABEL } from '../../shared/constants/field-ui.constants';
import { IconName } from '../../shared/ui/icon/icon-name.enum';
import { iconUrl } from '../../shared/ui/icon/icon-url';
import { Translate } from './types/editor.types';

/** The texts and icon files the engine draws on placed fields, in the host language. */
export function fieldTexts(t: Translate): FieldTexts {
  return {
    typeName: (type) => t(FIELD_TYPE_LABEL[type]),
    icon: (type) => iconUrl(FIELD_ICON[type]),
    tick: iconUrl(IconName.Check),
    tapToFill: t('WORD_EDITOR_TAP_TO_FILL'),
    signHere: t('WORD_EDITOR_SIGN_HERE'),
    initialHere: t('WORD_EDITOR_INITIAL_HERE'),
    stampHere: t('WORD_EDITOR_STAMP_HERE'),
    required: t('WORD_EDITOR_REQUIRED'),
  };
}
