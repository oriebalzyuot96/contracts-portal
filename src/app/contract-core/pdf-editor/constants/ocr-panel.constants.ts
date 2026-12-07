import type { FeatureSelectOption } from '../types/editor-port-feature-select.types';
import { OcrDigitStyle } from '../../ocr/enums/ocr-digit-style.enum';
import { OcrLanguage } from '../../ocr/enums/ocr-language.enum';
import { OcrScope } from '../enums/ocr-scope.enum';

export const LANGUAGE_OPTIONS: readonly FeatureSelectOption[] = [
  { value: OcrLanguage.Both, key: 'PDF_EDITOR_OCR_LANG_BOTH' },
  { value: OcrLanguage.Auto, key: 'PDF_EDITOR_OCR_LANG_AUTO' },
  { value: OcrLanguage.Arabic, key: 'PDF_EDITOR_OCR_LANG_AR' },
  { value: OcrLanguage.English, key: 'PDF_EDITOR_OCR_LANG_EN' },
];

export const SCOPE_OPTIONS: readonly FeatureSelectOption[] = [
  { value: OcrScope.CurrentPage, key: 'PDF_EDITOR_OCR_SCOPE_CURRENT' },
  { value: OcrScope.Range, key: 'PDF_EDITOR_OCR_SCOPE_RANGE' },
  { value: OcrScope.WholeDocument, key: 'PDF_EDITOR_OCR_SCOPE_ALL' },
];

export const DIGIT_OPTIONS: readonly FeatureSelectOption[] = [
  { value: OcrDigitStyle.Keep, key: 'PDF_EDITOR_OCR_DIGITS_KEEP' },
  { value: OcrDigitStyle.Latin, key: 'PDF_EDITOR_OCR_DIGITS_LATIN' },
  { value: OcrDigitStyle.ArabicIndic, key: 'PDF_EDITOR_OCR_DIGITS_ARABIC' },
];
