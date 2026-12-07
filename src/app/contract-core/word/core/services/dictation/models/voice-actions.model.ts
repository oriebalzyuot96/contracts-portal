import type { TranslationKey } from '../../../i18n/translation-key';
import type { TranslationParams } from '../../i18n/types/i18n.types';

/** What the dictation banner shows after a voice command: what it did (with Undo) or a yes / no question. */
export interface VoiceChip {
  key: TranslationKey;
  params: TranslationParams;
  /** The editor's change count right after the command: Undo applies while nothing else changed. */
  undoAt?: number;
  /** A question answered by «نعم» / «لا», or the chip's buttons. */
  ask?: true;
}

export interface PendingReplace {
  find: string;
  write: string;
}
