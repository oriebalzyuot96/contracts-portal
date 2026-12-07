import { TranslationKey } from '../../../../core/i18n/translation-key';

/** Looks up a translation; the dialog passes the editor's i18n. */
export type PictureTranslate = (key: TranslationKey) => string;
