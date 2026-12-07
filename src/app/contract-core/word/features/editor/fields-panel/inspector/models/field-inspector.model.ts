import { AlignMode } from '../../../../../engine/field-store';
import { Formatting } from '../../../../../engine/fields';
import { IconName } from '../../../../../shared/ui/icon/icon-name.enum';
import { TranslationKey } from '../../../../../core/i18n/translation-key';

export interface AlignTool {
  mode: AlignMode;
  icon: IconName;
  label: TranslationKey;
}

export interface TextAlignTool {
  value: Formatting['align'];
  icon: IconName;
  label: TranslationKey;
  testId: string;
}
