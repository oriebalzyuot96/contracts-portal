import { TranslationParams } from '../../../core/services/i18n/types/i18n.types';

/** The translate function, passed to option and menu builders. */
export type Translate = (key: string, params?: TranslationParams) => string;
