import { FIELD_CURRENCY, FIELD_DATE, FIELD_EMAIL, FIELD_IBAN, FIELD_IBAN_RUN, FIELD_NATIONAL_ID, FIELD_NUMBER, FIELD_PHONE } from '../constants/ocr-fields.constants';
import { OcrFieldKind } from '../enums/ocr-field-kind.enum';
import type { OcrField } from '../models/ocr-field.model';
import { isValidIban, joinedIbanLength } from './ocr-iban.util';

const EASTERN_DIGIT = /[٠-٩۰-۹]/g;
const AMOUNT = new RegExp(`(?:(?:${FIELD_CURRENCY}) ?(${FIELD_NUMBER}))|(?:(${FIELD_NUMBER}) ?(?:${FIELD_CURRENCY}))`, 'g');

/** The text with every Eastern digit written as a Western one, character for character, so positions stay the same. */
function westernDigits(text: string): string {
  return text.replace(EASTERN_DIGIT, digit => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/**
 * Picks the data out of a read text: dates, amounts with their currency, account numbers (checked),
 * phone numbers, email addresses and identity numbers. Each value is given as it was written (its
 * own digit system), once, in reading order. A stretch of text is given to the first kind that
 * claims it, in the order account number, email, date, phone, identity number, amount, so the digits
 * of an account number are not also reported as a phone. Only rules: nothing leaves the device.
 * O(length) per rule.
 */
export function extractFields(text: string): OcrField[] {
  const plain = westernDigits(text);
  const taken: [number, number][] = [];
  const fields: OcrField[] = [];
  const free = (from: number, to: number): boolean => taken.every(([start, end]) => to <= start || from >= end);
  const claim = (kind: OcrFieldKind, from: number, to: number, valid = true): void => {
    if (!free(from, to)) return;
    taken.push([from, to]);
    fields.push({ kind, value: text.slice(from, to).trim(), at: from, valid });
  };
  const each = (pattern: RegExp, kind: OcrFieldKind, valid: (found: string) => boolean = () => true): void => {
    for (const found of plain.matchAll(pattern)) claim(kind, found.index, found.index + found[0].length, valid(found[0]));
  };
  for (const found of plain.matchAll(FIELD_IBAN_RUN)) {
    const length = joinedIbanLength(found[1]);
    if (length !== null) claim(OcrFieldKind.Iban, found.index, found.index + length);
  }
  each(FIELD_IBAN, OcrFieldKind.Iban, isValidIban);
  each(FIELD_EMAIL, OcrFieldKind.Email);
  each(FIELD_DATE, OcrFieldKind.Date);
  each(FIELD_PHONE, OcrFieldKind.Phone);
  each(FIELD_NATIONAL_ID, OcrFieldKind.NationalId);
  for (const found of plain.matchAll(AMOUNT)) claim(OcrFieldKind.Amount, found.index, found.index + found[0].length);
  const seen = new Set<string>();
  return fields
    .sort((a, b) => a.at - b.at)
    .filter(field => {
      const key = field.kind + ':' + field.value;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
