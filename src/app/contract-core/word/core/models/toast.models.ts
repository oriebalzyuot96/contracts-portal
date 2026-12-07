import { TranslationKey } from '../i18n/translation-key';

/** A button on a notice, such as Undo after a delete. */
export interface ToastAction {
  label: TranslationKey;
  run: () => void;
  /** Whether the action still applies; the button goes as soon as it does not (another edit came first). */
  valid?: () => boolean;
}
