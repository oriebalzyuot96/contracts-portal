import type { TranslationKey } from '../../../../core/i18n/translation-key';

export interface RuleText {
  title: TranslationKey;
  hint: TranslationKey;
  fix: TranslationKey | null;
}
