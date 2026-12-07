import type { TranslationKey } from '../../../../core/i18n/translation-key';
import type { ImproveKind } from '../../../../engine/improve/improve.enum';

/** One fix as the Improve document dialog lists it. */
export interface ImproveRow {
  kind: ImproveKind;
  label: TranslationKey;
  hint: TranslationKey;
}

/** A table design of the Redesign tables gallery, with the fills its preview shows as RRGGBB. */
export interface ImproveTableDesign {
  id: string;
  label: string;
  head: string;
  band: string;
}
