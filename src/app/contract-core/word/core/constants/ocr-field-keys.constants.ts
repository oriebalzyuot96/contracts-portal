import { OcrFieldKind } from '../../../ocr/enums/ocr-field-kind.enum';

/** The name shown for each kind of data found in a read text. */
export const OCR_FIELD_KEYS: Readonly<Record<OcrFieldKind, string>> = {
  [OcrFieldKind.Date]: 'WORD_EDITOR_OCR_FIELD_DATE',
  [OcrFieldKind.Amount]: 'WORD_EDITOR_OCR_FIELD_AMOUNT',
  [OcrFieldKind.Iban]: 'WORD_EDITOR_OCR_FIELD_IBAN',
  [OcrFieldKind.Phone]: 'WORD_EDITOR_OCR_FIELD_PHONE',
  [OcrFieldKind.Email]: 'WORD_EDITOR_OCR_FIELD_EMAIL',
  [OcrFieldKind.NationalId]: 'WORD_EDITOR_OCR_FIELD_NATIONAL_ID',
};
