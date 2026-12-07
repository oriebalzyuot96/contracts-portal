import { IconNameRef } from '../../../../shared/ui/icon/icon-name.enum';
import { SignatureTab } from '../../../../core/enums/fields-tab.enum';
import { TranslationKey } from '../../../../core/i18n/translation-key';

export interface SignatureTabOption {
  id: SignatureTab;
  label: TranslationKey;
  icon: IconNameRef;
  testId: string;
}

/** A pen point: position on the pad in CSS pixels and the line width there. */
export interface StrokePoint {
  x: number;
  y: number;
  w: number;
}

export interface Stroke {
  color: string;
  points: StrokePoint[];
}
