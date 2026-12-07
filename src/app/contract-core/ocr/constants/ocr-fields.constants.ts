/** A date written with numbers: 14/11/2026, 2026-11-14, 14.11.2026. Matched on text whose digits were made Western. */
export const FIELD_DATE = /(?<![\d/.-])(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}[/.-]\d{1,2}[/.-]\d{1,2})(?![\d/.-])/g;

/** An email address. */
export const FIELD_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

/** An account number: two letters, two digits, then letters and digits in groups that may be spaced. */
export const FIELD_IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g;

/**
 * Every place an account number may start, with the run of space-separated letter and digit groups
 * after it (group 1), for numbers split anywhere, as OCR does with "SA038000000060801 0167519".
 * A lookahead, so runs overlap and each start is tried.
 */
export const FIELD_IBAN_RUN = /\b(?=([A-Z]{2}\d{2}[A-Z0-9]*(?: [A-Z0-9]+)+))/g;

/** A phone number: Saudi mobile (05xxxxxxxx, 9665xxxxxxxx) or an international number that starts with +. */
export const FIELD_PHONE = /(?<![\d+])(?:\+\d[\d -]{7,14}\d|009665\d{8}|9665\d{8}|05\d{8})(?!\d)/g;

/** A national identity or residence number: ten digits that start with 1 or 2. */
export const FIELD_NATIONAL_ID = /(?<!\d)[12]\d{9}(?!\d)/g;

/** A number with thousands groups or decimals, or of three digits or more: the amount beside a currency word. */
export const FIELD_NUMBER = '\\d{1,3}(?:[,\\u066c]\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?';

/** Currency words and codes that mark the number beside them as an amount. */
export const FIELD_CURRENCY = '\\u0631\\u064a\\u0627\\u0644(?: \\u0633\\u0639\\u0648\\u062f\\u064a)?|\\u0631\\.\\u0633|\\u062f\\u0631\\u0647\\u0645|\\u062f\\u064a\\u0646\\u0627\\u0631|\\u062f\\u0648\\u0644\\u0627\\u0631|\\u064a\\u0648\\u0631\\u0648|SAR|USD|AED|EUR|SR|\\$';
