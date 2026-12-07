import { dateFormat, numberFormat } from './intl-cache';
import { parseAmount, tafqeet } from './tafqeet';
import { VariableType, DateCalendarKind, AmountFormat, VariableError } from './variables.enum';
import { TafqeetLang } from './tafqeet.enum';

export { VariableType, DateCalendarKind, AmountFormat, VariableError };

/**
 * Typed template variables: what a placeholder holds, whether it must be filled, its default,
 * help text and display format. Each is kept in the .docx as a document variable (w:docVar in
 * word/settings.xml), which Word preserves untouched and can show with a DOCVARIABLE field.
 */

export const VARIABLE_TYPES: readonly VariableType[] = [
  VariableType.Text,
  VariableType.Date,
  VariableType.Amount,
  VariableType.Number,
  VariableType.NationalId,
  VariableType.Iban,
  VariableType.Phone,
  VariableType.Email,
  VariableType.List,
];

export interface VariableSpec {
  key: string;
  type: VariableType;
  calendar: DateCalendarKind;
  required: boolean;
  defaultValue: string;
  help: string;
  /** Amounts: an AmountFormat; dates: a picture such as dd/MM/yyyy; otherwise unused. */
  format: string;
  options: string[];
}

/** Prefix of the w:docVar names the editor owns; other document variables are left alone. */
export const DOC_VAR_PREFIX = 'wce.var:';

export function newVariable(key: string, type: VariableType = VariableType.Text): VariableSpec {
  return {
    key,
    type,
    calendar: DateCalendarKind.Gregorian,
    required: false,
    defaultValue: '',
    help: '',
    format:
      type === VariableType.Amount ? 'grouped' : type === VariableType.Date ? 'dd/MM/yyyy' : '',
    options: [],
  };
}

const toLatinDigits = (s: string) =>
  s
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));

/** Luhn check, which Saudi national and residence ids (10 digits) use. */
export function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = +digits[digits.length - 1 - i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** A Saudi national id (starts with 1) or residence id (starts with 2): 10 digits passing Luhn. */
export function validNationalId(value: string): boolean {
  const s = toLatinDigits(value).replace(/\s/g, '');
  return /^[12]\d{9}$/.test(s) && luhnValid(s);
}

function mod97(numeric: string): number {
  let r = 0;
  for (const ch of numeric) r = (r * 10 + +ch) % 97;
  return r;
}

const ibanNumeric = (s: string) =>
  (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));

/** A Saudi IBAN: SA, two check digits and 20 more digits (22 in all), with the ISO 13616 mod-97 check. */
export function validIban(value: string): boolean {
  const s = toLatinDigits(value).replace(/\s/g, '').toUpperCase();
  return /^SA\d{22}$/.test(s) && mod97(ibanNumeric(s)) === 1;
}

/** The check digits that make an IBAN of these 20 digits valid. */
export function saudiIban(bban: string): string {
  const check = 98 - mod97(ibanNumeric(`SA00${bban}`));
  return `SA${String(check).padStart(2, '0')}${bban}`;
}

/** A Saudi number written as +966 and nine digits (mobile 5XXXXXXXX or a landline), or null. */
export function normalizePhone(value: string): string | null {
  const s = toLatinDigits(value).replace(/[\s()-]/g, '');
  const m = /^(?:\+966|00966|966|0)?([1-9]\d{8})$/.exec(s);
  return m ? `+966${m[1]}` : null;
}

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** yyyy-mm-dd, or dd/mm/yyyy (also with - or .), as {y, m, d}. */
export function parseDate(value: string): { y: number; m: number; d: number } | null {
  const s = toLatinDigits(value)
    .trim()
    .replace(/\s*هـ$/, '');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  return m ? { y: +m[3], m: +m[2], d: +m[1] } : null;
}

function validDate(value: string, calendar: DateCalendarKind): boolean {
  const p = parseDate(value);
  if (!p || p.m < 1 || p.m > 12 || p.d < 1) return false;
  if (calendar === DateCalendarKind.Hijri) return p.y >= 1300 && p.y <= 1600 && p.d <= 30;
  const when = new Date(Date.UTC(p.y, p.m - 1, p.d));
  return (
    when.getUTCFullYear() === p.y && when.getUTCMonth() === p.m - 1 && when.getUTCDate() === p.d
  );
}

/** Why a value does not fit its variable, or null when it does. An empty optional value always fits. */
export function validateValue(spec: VariableSpec, value: string): VariableError | null {
  const v = value.trim();
  if (!v) return spec.required ? VariableError.Required : null;
  switch (spec.type) {
    case VariableType.Amount: {
      const n = parseAmount(v);
      return n === null ? VariableError.Amount : null;
    }
    case VariableType.Number:
      return /^-?\d+(\.\d+)?$/.test(toLatinDigits(v).replace(/[,٬]/g, ''))
        ? null
        : VariableError.Number;
    case VariableType.NationalId:
      return validNationalId(v) ? null : VariableError.NationalId;
    case VariableType.Iban:
      return validIban(v) ? null : VariableError.Iban;
    case VariableType.Phone:
      return normalizePhone(v) ? null : VariableError.Phone;
    case VariableType.Email:
      return EMAIL.test(v) ? null : VariableError.Email;
    case VariableType.Date:
      return validDate(v, spec.calendar) ? null : VariableError.Date;
    case VariableType.List:
      return spec.options.includes(v) ? null : VariableError.List;
    default:
      return null;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The value as the variable's format writes it in the document. */
export function formatValue(spec: VariableSpec, value: string): string {
  const v = value.trim();
  if (!v || validateValue({ ...spec, required: false }, v)) return v;
  if (spec.type === VariableType.Amount) {
    const n = parseAmount(v)!;
    switch (spec.format as AmountFormat) {
      case AmountFormat.WordsAr:
        return tafqeet(n, { lang: TafqeetLang.Ar });
      case AmountFormat.WordsEn:
        return tafqeet(n, { lang: TafqeetLang.En });
      case AmountFormat.Plain:
        return String(n);
      default:
        return numberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
    }
  }
  if (spec.type === VariableType.Phone) return normalizePhone(v)!;
  if (spec.type === VariableType.Iban)
    return toLatinDigits(v)
      .replace(/\s/g, '')
      .toUpperCase()
      .replace(/(.{4})(?=.)/g, '$1 ');
  if (spec.type === VariableType.Date) {
    const p = parseDate(v)!;
    const picture = spec.format || 'dd/MM/yyyy';
    const text = picture.replace(/yyyy|MM|dd/g, t =>
      t === 'yyyy' ? String(p.y) : t === 'MM' ? pad(p.m) : pad(p.d)
    );
    return spec.calendar === DateCalendarKind.Hijri ? `${text} هـ` : text;
  }
  return v;
}

function hijriToday(now: Date): string {
  const parts = dateFormat('en-u-ca-islamic-umalqura-nu-latn', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(now);
  const get = (t: string) => parseInt(parts.find(p => p.type === t)?.value ?? '1', 10);
  return `${pad(get('day'))}/${pad(get('month'))}/${get('year')}`;
}

/** A value to preview the variable with: its default, else a valid example of its type. */
export function sampleValue(spec: VariableSpec, now = new Date()): string {
  if (spec.defaultValue.trim()) return spec.defaultValue.trim();
  switch (spec.type) {
    case VariableType.Amount:
      return '150000';
    case VariableType.Number:
      return '12';
    case VariableType.NationalId:
      return '1000000008';
    case VariableType.Iban:
      return saudiIban('80000000608010167519');
    case VariableType.Phone:
      return '+966512345678';
    case VariableType.Email:
      return 'name@example.com';
    case VariableType.Date:
      return spec.calendar === DateCalendarKind.Hijri
        ? hijriToday(now)
        : `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    case VariableType.List:
      return spec.options[0] ?? '';
    default:
      return spec.key;
  }
}

// ---- storage in w:docVars ----

interface Stored {
  t: VariableType;
  cal?: DateCalendarKind;
  req?: boolean;
  def?: string;
  help?: string;
  fmt?: string;
  opt?: string[];
}

export function variableDocVar(spec: VariableSpec): [string, string] {
  const s: Stored = { t: spec.type };
  if (spec.type === VariableType.Date) s.cal = spec.calendar;
  if (spec.required) s.req = true;
  if (spec.defaultValue) s.def = spec.defaultValue;
  if (spec.help) s.help = spec.help;
  if (spec.format) s.fmt = spec.format;
  if (spec.type === VariableType.List && spec.options.length) s.opt = spec.options;
  return [DOC_VAR_PREFIX + spec.key, JSON.stringify(s)];
}

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');

/** A stored variable, or null for a document variable that is not one of the editor's or is damaged. */
export function readVariable(name: string, value: string): VariableSpec | null {
  if (!name.startsWith(DOC_VAR_PREFIX)) return null;
  const key = name.slice(DOC_VAR_PREFIX.length);
  if (!key) return null;
  try {
    const o = JSON.parse(value) as Record<string, unknown>;
    const type = VARIABLE_TYPES.includes(o['t'] as VariableType)
      ? (o['t'] as VariableType)
      : VariableType.Text;
    return {
      key,
      type,
      calendar:
        o['cal'] === DateCalendarKind.Hijri ? DateCalendarKind.Hijri : DateCalendarKind.Gregorian,
      required: o['req'] === true,
      defaultValue: str(o['def']),
      help: str(o['help']),
      format: str(o['fmt'], 40),
      options: Array.isArray(o['opt'])
        ? o['opt']
            .filter((x): x is string => typeof x === 'string')
            .slice(0, 200)
            .map(x => x.slice(0, 200))
        : [],
    };
  } catch {
    return null;
  }
}
