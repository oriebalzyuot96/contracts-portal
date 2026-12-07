import { isCharList } from '../../../engine/special-chars';
import type { SavedSpecialChars } from './models/special-char-dialog.model';

export const isSavedSpecialChars = (v: unknown): v is SavedSpecialChars =>
  !!v &&
  typeof v === 'object' &&
  isCharList((v as SavedSpecialChars).recent) &&
  isCharList((v as SavedSpecialChars).favourites);
