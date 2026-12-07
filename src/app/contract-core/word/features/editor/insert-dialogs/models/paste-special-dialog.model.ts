import { PasteKind } from '../enums/paste-kind.enum';
import type { TranslationKey } from '../../../../core/i18n/translation-key';

export interface PasteChoice {
  kind: PasteKind;
  label: TranslationKey;
}
