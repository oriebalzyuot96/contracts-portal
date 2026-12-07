import { PageNumberPreset } from '../enums/page-stamps-page-number-preset.enum';
import type { StampWords } from '../types/page-stamps.types';

/** The words each preset writes, whatever language the editor is in. */
export const PAGE_NUMBER_WORDS: Readonly<Record<PageNumberPreset, StampWords>> = {
  [PageNumberPreset.English]: { pageWord: 'Page', ofWord: 'of' },
  [PageNumberPreset.Arabic]: { pageWord: 'صفحة', ofWord: 'من' },
};
