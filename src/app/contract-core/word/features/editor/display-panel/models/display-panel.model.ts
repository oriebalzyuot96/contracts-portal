import { IconNameRef } from '../../../../shared/ui/icon/icon-name.enum';
import { TranslationKey } from '../../../../core/i18n/translation-key';

/** A choice in one of the panel's option groups, labelled by a translation key. */
export interface PanelChoice<T> {
  value: T;
  label: TranslationKey;
  icon?: IconNameRef;
}
