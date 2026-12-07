import { TranslationKey } from '../../../../core/i18n/translation-key';
import { IconNameRef } from '../../../../shared/ui/icon/icon-name.enum';

/** The editor's main features, one line each, as the "What can I do here?" help lists them. */
export const FEATURE_GUIDE: readonly { icon: IconNameRef; title: TranslationKey; text: TranslationKey }[] = [
  { icon: 'text', title: 'WORD_EDITOR_GUIDE_FORMAT_TITLE', text: 'WORD_EDITOR_GUIDE_FORMAT_TEXT' },
  { icon: 'plus', title: 'WORD_EDITOR_GUIDE_INSERT_TITLE', text: 'WORD_EDITOR_GUIDE_INSERT_TEXT' },
  { icon: 'braces', title: 'WORD_EDITOR_GUIDE_FIELDS_TITLE', text: 'WORD_EDITOR_GUIDE_FIELDS_TEXT' },
  { icon: 'scanText', title: 'WORD_EDITOR_GUIDE_OCR_TITLE', text: 'WORD_EDITOR_GUIDE_OCR_TEXT' },
  { icon: 'comment', title: 'WORD_EDITOR_GUIDE_REVIEW_TITLE', text: 'WORD_EDITOR_GUIDE_REVIEW_TEXT' },
  { icon: 'search', title: 'WORD_EDITOR_GUIDE_FIND_TITLE', text: 'WORD_EDITOR_GUIDE_FIND_TEXT' },
  { icon: 'download', title: 'WORD_EDITOR_GUIDE_DOWNLOAD_TITLE', text: 'WORD_EDITOR_GUIDE_DOWNLOAD_TEXT' },
  { icon: 'accessibility', title: 'WORD_EDITOR_GUIDE_VOICE_TITLE', text: 'WORD_EDITOR_GUIDE_VOICE_TEXT' },
];
