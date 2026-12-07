import { dateFormat } from './intl-cache';
import { DateCalendar, DateLang } from './date-formats.enum';

export { DateCalendar, DateLang };

/**
 * Word's Insert Date and Time: date and time pictures in the DATE and TIME field syntax (17.16.4.1),
 * written out in the Gregorian or the Umm al-Qura Hijri calendar with Arabic or English names.
 */
export interface DateStyle {
  calendar: DateCalendar;
  lang: DateLang;
  /** Write the digits as Arabic-Indic digits (٠١٢...). */
  arabicDigits: boolean;
}

/** The pictures the dialog offers, dates first and then times, as Word lists them. */
export const DATE_PICTURES: readonly string[] = [
  'dd/MM/yyyy',
  'd/M/yyyy',
  'yyyy-MM-dd',
  'dddd, d MMMM yyyy',
  'd MMMM yyyy',
  'MMMM yyyy',
  'dd/MM/yy',
  'dd/MM/yyyy HH:mm',
  'h:mm am/pm',
  'h:mm:ss am/pm',
  'HH:mm',
  'HH:mm:ss',
];

const TOKEN =
  /'[^']*'|dddd|ddd|dd|d|MMMM|MMM|MM|M|yyyy|yy|HH|H|hh|h|mm|m|ss|s|am\/pm|AM\/PM|[\s\S]/g;
const DATE_TOKEN = /^(d{1,4}|M{1,4}|yy|yyyy)$/;
const ARABIC_ZERO = 0x0660;

const calendarId = (c: DateCalendar) => (c === DateCalendar.Hijri ? 'islamic-umalqura' : 'gregory');
const locale = (s: Pick<DateStyle, 'calendar' | 'lang'>) =>
  `${s.lang === DateLang.Ar ? 'ar' : 'en'}-u-ca-${calendarId(s.calendar)}-nu-latn`;

function numbers(date: Date, calendar: DateCalendar): { y: number; m: number; d: number } {
  const parts = dateFormat(`en-u-ca-${calendarId(calendar)}-nu-latn`, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => parseInt(parts.find(p => p.type === type)?.value ?? '0', 10);
  return { y: get('year'), m: get('month'), d: get('day') };
}

const name = (date: Date, s: DateStyle, o: Intl.DateTimeFormatOptions) =>
  dateFormat(locale(s), o).format(date);
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export const toArabicDigits = (text: string) =>
  text.replace(/\d/g, d => String.fromCharCode(ARABIC_ZERO + +d));

/** True when the picture shows a part of the date, not only the time. */
export const hasDatePart = (picture: string) =>
  (picture.match(TOKEN) ?? []).some(t => DATE_TOKEN.test(t));

/** The date written with a Word date-time picture. */
export function formatDate(picture: string, date: Date, s: DateStyle): string {
  const n = numbers(date, s.calendar);
  const hours = date.getHours();
  const ar = s.lang === DateLang.Ar;
  const out = (picture.match(TOKEN) ?? [])
    .map(t => {
      switch (t) {
        case 'd':
          return String(n.d);
        case 'dd':
          return pad(n.d);
        case 'ddd':
          return name(date, s, { weekday: 'short' });
        case 'dddd':
          return name(date, s, { weekday: 'long' });
        case 'M':
          return String(n.m);
        case 'MM':
          return pad(n.m);
        case 'MMM':
          return name(date, s, { month: 'short' });
        case 'MMMM':
          return name(date, s, { month: 'long' });
        case 'yy':
          return pad(n.y % 100);
        case 'yyyy':
          return pad(n.y, 4);
        case 'H':
          return String(hours);
        case 'HH':
          return pad(hours);
        case 'h':
          return String(hours % 12 || 12);
        case 'hh':
          return pad(hours % 12 || 12);
        case 'm':
          return String(date.getMinutes());
        case 'mm':
          return pad(date.getMinutes());
        case 's':
          return String(date.getSeconds());
        case 'ss':
          return pad(date.getSeconds());
        case 'am/pm':
          return ar ? (hours < 12 ? 'ص' : 'م') : hours < 12 ? 'am' : 'pm';
        case 'AM/PM':
          return ar ? (hours < 12 ? 'ص' : 'م') : hours < 12 ? 'AM' : 'PM';
        case ',':
          return ar ? '،' : ',';
        default:
          return t.startsWith("'") ? t.slice(1, -1) : t;
      }
    })
    .join('');
  return s.arabicDigits ? toArabicDigits(out) : out;
}

/** The field code Word writes for the picture: DATE (TIME for a time alone), \h for the Hijri calendar. */
export function dateFieldCode(picture: string, calendar: DateCalendar): string {
  const kind = hasDatePart(picture) ? 'DATE' : 'TIME';
  return `${kind} \\@ "${picture}"${calendar === DateCalendar.Hijri ? ' \\h' : ''}`;
}

/** A DATE or TIME field code read back: its picture and calendar, or null for any other field. */
export function readDateField(code: string): { picture: string; calendar: DateCalendar } | null {
  const m = /^\s*(DATE|TIME)\b(.*)$/i.exec(code);
  if (!m) return null;
  const pic = /\\@\s*(?:"([^"]*)"|(\S+))/.exec(m[2]);
  const picture = pic
    ? (pic[1] ?? pic[2])
    : m[1].toUpperCase() === 'TIME'
      ? 'h:mm am/pm'
      : 'dd/MM/yyyy';
  return { picture, calendar: /\\h\b/i.test(m[2]) ? DateCalendar.Hijri : DateCalendar.Gregory };
}

/** How an earlier result was written, so an update keeps its language and digits. */
export function styleOfResult(text: string, calendar: DateCalendar): DateStyle {
  return {
    calendar,
    lang: /[ء-ي]/.test(text) ? DateLang.Ar : DateLang.En,
    arabicDigits: /[٠-٩]/.test(text),
  };
}
