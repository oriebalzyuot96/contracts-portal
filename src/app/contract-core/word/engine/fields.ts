import { dateFormat } from './intl-cache';
import { t } from './i18n';
import { Validation } from './fields.enum';

export { Validation };
/** Field types, validation and placement for fields placed on pages. Positions are PDF points. */
export type FieldType =
  | 'Signature'
  | 'Initials'
  | 'Stamp'
  | 'SignDate'
  | 'HijriDate'
  | 'FullName'
  | 'Email'
  | 'Mobile'
  | 'JobTitle'
  | 'Company'
  | 'Text'
  | 'Checkbox'
  | 'RadioGroup'
  | 'Dropdown'
  | 'MultiSelect'
  | 'Image'
  | 'QrCode'
  | 'Barcode';

export type FieldValue = string | boolean | null;

export interface Formatting {
  fontFamily: string;
  background: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  borderColor: string;
  align: 'start' | 'center' | 'end';
}

export interface Signer {
  id: string;
  name: string;
  color: string;
}

/** Position and size are PDF points measured from the top-left corner of a 1-based page. */
export interface SignatureField {
  id: string;
  label: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  type: FieldType;
  signerId: string;
  required: boolean;
  readOnly: boolean;
  fontSize: number;
  value: FieldValue;
  options?: string[];
  hint?: string;
  defaultValue?: string;
  characterLimit?: number;
  validation?: Validation;
  dir?: 'auto' | 'rtl' | 'ltr';
  dateFormat?: string;
  stampShape?: 'circle' | 'square' | 'rectangle';
  departmentId?: string;
  locked?: boolean;
  fixedSize?: boolean;
  forceApply?: boolean;
  groupId?: string;
  checkedByDefault?: boolean;
  formatting?: Formatting;
}

export const DEFAULT_FORMATTING: Formatting = {
  fontFamily: 'Arial',
  background: '',
  bold: false,
  italic: false,
  underline: false,
  color: '#111827',
  borderColor: '',
  align: 'start',
};

export const DEFAULT_SIGNERS: Signer[] = [
  { id: 's1', name: t('WORD_EDITOR_FIRST_PARTY'), color: '#7c3aed' },
  { id: 's2', name: t('WORD_EDITOR_SECOND_PARTY'), color: '#0e7490' },
  { id: 's3', name: t('WORD_EDITOR_THIRD_PARTY'), color: '#db2777' },
];

export const SIGNER_COLORS = ['#7c3aed', '#0e7490', '#db2777', '#b45309', '#15803d', '#1d4ed8'];

/** Palette sections, in order. */
export enum FieldGroup {
  Signing = 'signing',
  Identity = 'identity',
  Input = 'input',
  Choice = 'choice',
  Media = 'media',
}

export interface FieldMeta {
  type: FieldType;
  /** Translation key of the type name, the fallback when the app passes no field texts. */
  label: string;
  group: FieldGroup;
  /** Default size in points on an A4 page. */
  width: number;
  height: number;
  auto?: boolean;
}

const A4W = 595.3;
const A4H = 841.9;
const meta = (
  type: FieldType,
  label: string,
  group: FieldGroup,
  w: number,
  h: number,
  auto = false
): FieldMeta => ({
  type,
  label,
  group,
  width: Math.round(w * A4W),
  height: Math.round(h * A4H),
  auto,
});

export const FIELD_META: Record<FieldType, FieldMeta> = {
  Signature: {
    ...meta('Signature', t('WORD_EDITOR_SIGNATURE'), FieldGroup.Signing, 0.27, 0.0713),
    width: 160,
    height: 60,
  },
  Initials: meta('Initials', t('WORD_EDITOR_INITIALS'), FieldGroup.Signing, 0.12, 0.05),
  Stamp: meta('Stamp', t('WORD_EDITOR_STAMP'), FieldGroup.Signing, 0.16, 0.11),
  SignDate: meta('SignDate', t('WORD_EDITOR_SIGNING_DATE'), FieldGroup.Signing, 0.18, 0.035, true),
  HijriDate: meta('HijriDate', t('WORD_EDITOR_HIJRI_DATE'), FieldGroup.Signing, 0.2, 0.035, true),
  FullName: meta('FullName', t('WORD_EDITOR_FULL_NAME'), FieldGroup.Identity, 0.24, 0.035),
  Email: meta('Email', t('WORD_EDITOR_EMAIL_ADDRESS'), FieldGroup.Identity, 0.26, 0.035),
  Mobile: meta('Mobile', t('WORD_EDITOR_MOBILE'), FieldGroup.Identity, 0.2, 0.035),
  JobTitle: meta('JobTitle', t('WORD_EDITOR_JOB_TITLE'), FieldGroup.Identity, 0.22, 0.035),
  Company: meta('Company', t('WORD_EDITOR_COMPANY'), FieldGroup.Identity, 0.24, 0.035),
  Text: meta('Text', t('WORD_EDITOR_FIELD_TEXT'), FieldGroup.Input, 0.24, 0.035),
  Checkbox: meta('Checkbox', t('WORD_EDITOR_CHECKBOX'), FieldGroup.Choice, 0.035, 0.025),
  RadioGroup: meta('RadioGroup', t('WORD_EDITOR_SINGLE_CHOICE'), FieldGroup.Choice, 0.2, 0.06),
  Dropdown: meta('Dropdown', t('WORD_EDITOR_DROPDOWN'), FieldGroup.Choice, 0.22, 0.035),
  MultiSelect: meta('MultiSelect', t('WORD_EDITOR_MULTI_SELECT'), FieldGroup.Choice, 0.22, 0.08),
  Image: meta('Image', t('WORD_EDITOR_IMAGE'), FieldGroup.Media, 0.2, 0.12),
  QrCode: meta('QrCode', t('WORD_EDITOR_QR_CODE'), FieldGroup.Media, 0.1, 0.07),
  Barcode: meta('Barcode', t('WORD_EDITOR_BARCODE'), FieldGroup.Media, 0.24, 0.05, true),
};

/** Order of the types in the palette, as in the PDF editor. */
const PALETTE_ORDER: readonly FieldType[] = [
  'Text',
  'Stamp',
  'Email',
  'Checkbox',
  'RadioGroup',
  'Dropdown',
  'MultiSelect',
  'Initials',
  'FullName',
  'Signature',
  'Mobile',
  'JobTitle',
  'Company',
  'HijriDate',
  'SignDate',
  'Barcode',
  'Image',
  'QrCode',
];

export const FIELD_GROUPS: readonly { id: FieldGroup; types: FieldType[] }[] = Object.values(
  FieldGroup
).map(id => ({
  id,
  types: PALETTE_ORDER.filter(t => FIELD_META[t].group === id),
}));

/** Field types offered by quick add in the field context menu. */
export const QUICK_ADD_TYPES: readonly FieldType[] = [
  'Signature',
  'Initials',
  'SignDate',
  'Text',
  'Checkbox',
  'Stamp',
];

/** Types filled by drawing, typing or uploading an image in the signature dialog. */
export const DRAWN_TYPES: readonly FieldType[] = ['Signature', 'Initials', 'Stamp', 'Image'];

export const DEPARTMENTS = [
  { id: 'd1', name: t('WORD_EDITOR_LEGAL') },
  { id: 'd2', name: t('WORD_EDITOR_FINANCE') },
  { id: 'd3', name: t('WORD_EDITOR_PROCUREMENT') },
];

const FORCE_DEFAULT = new Set<FieldType>(['Initials', 'FullName', 'Stamp', 'Signature']);

const PATTERNS: Record<Exclude<Validation, 'none'>, RegExp> = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  mobileSa: /^(?:\+?966|0)?5\d{8}$/,
  number: /^-?\d+(?:[.,]\d+)?$/,
  nationalId: /^[12]\d{9}$/,
  iban: /^SA\d{2}[A-Z0-9]{20}$/,
};

export function newField(
  type: FieldType,
  page: number,
  x: number,
  y: number,
  signerId: string,
  n: number
): SignatureField {
  const m = FIELD_META[type];
  const choices = type === 'RadioGroup' || type === 'Dropdown' || type === 'MultiSelect';
  return {
    id: crypto.randomUUID(),
    type,
    page,
    x,
    y,
    width: m.width,
    height: m.height,
    label: type === 'Signature' ? t('WORD_EDITOR_SIGNATURE_N', { n }) : '',
    required: true,
    readOnly: false,
    signerId,
    fontSize: 10,
    value: null,
    options: choices ? [t('WORD_EDITOR_OPTION_1'), t('WORD_EDITOR_OPTION_2')] : undefined,
    formatting: { ...DEFAULT_FORMATTING },
    validation:
      type === 'Email'
        ? Validation.Email
        : type === 'Mobile'
          ? Validation.MobileSa
          : Validation.None,
    dir: 'auto',
    forceApply: FORCE_DEFAULT.has(type),
    stampShape: type === 'Stamp' ? 'circle' : undefined,
  };
}

/** Arabic-Indic digits, spaces and dashes don't count against validation. */
export function validate(f: SignatureField): boolean {
  if (!f.validation || f.validation === Validation.None || typeof f.value !== 'string' || !f.value)
    return true;
  const plain = f.value
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s-]/g, '');
  return PATTERNS[f.validation].test(
    f.validation === Validation.Email ? f.value.trim() : plain.toUpperCase()
  );
}

export function isFilled(f: SignatureField): boolean {
  if (f.type === 'Checkbox') return f.value === true;
  return f.value !== null && f.value !== '' && validate(f);
}

export function multiValues(v: FieldValue): string[] {
  return typeof v === 'string' && v ? v.split('\n') : [];
}

/** "1-3,5" becomes [1,2,3,5] within 1..max; null when the text isn't a valid range. */
export function parsePageRange(text: string, max: number): number[] | null {
  if (!/^[\d,\-\s]*$/.test(text) || !text.trim()) return null;
  const pages = new Set<number>();
  for (const part of text
    .split(',')
    .map(p => p.trim())
    .filter(Boolean)) {
    const [a, b] = part.split('-').map(n => Number(n.trim()));
    if (!a || (part.includes('-') && !b)) return null;
    const [from, to] = b ? [Math.min(a, b), Math.max(a, b)] : [a, a];
    if (from < 1 || to > max) return null;
    for (let p = from; p <= to; p++) pages.add(p);
  }
  return [...pages].sort((x, y) => x - y);
}

/** A field's value as text; dates follow their calendar and format. */
export function displayValue(f: SignatureField): string {
  const v = f.value;
  if (typeof v !== 'string') return v === true ? '✓' : '';
  if (f.type === 'MultiSelect') return multiValues(v).join('، ');
  if ((f.type === 'SignDate' || f.type === 'HijriDate') && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const calendar = f.type === 'HijriDate' ? 'islamic-umalqura' : 'gregory';
    const format = f.dateFormat ?? 'd MMMM yyyy';
    if (format === 'd MMMM yyyy') {
      return dateFormat(`ar-SA-u-ca-${calendar}`, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(date);
    }
    const parts = Object.fromEntries(
      dateFormat(`en-SA-u-ca-${calendar}-nu-latn`, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
        .formatToParts(date)
        .map(p => [p.type, p.value])
    );
    return format === 'yyyy-MM-dd'
      ? `${parts['year']}-${parts['month']}-${parts['day']}`
      : `${parts['day']}/${parts['month']}/${parts['year']}`;
  }
  return v;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const overlaps = (a: Box, b: Box, gap = 0) =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

export function boundsOf(list: Box[]): Box {
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const b of list) {
    x = Math.min(x, b.x);
    y = Math.min(y, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return { x, y, width: right - x, height: bottom - y };
}

/** Nearest position on the page that covers no other field, searched in rings; null when full. */
export function findFreeSpot(
  box: Box,
  others: Box[],
  pageW: number,
  pageH: number
): { x: number; y: number } | null {
  const fits = (x: number, y: number) => !others.some(o => overlaps({ ...box, x, y }, o, 2));
  const cx = Math.min(Math.max(box.x, 0), pageW - box.width);
  const cy = Math.min(Math.max(box.y, 0), pageH - box.height);
  if (fits(cx, cy)) return { x: cx, y: cy };
  const step = 12;
  for (let r = step; r < Math.max(pageW, pageH); r += step) {
    for (let a = 0; a < 16; a++) {
      const x = cx + Math.cos((a * Math.PI) / 8) * r;
      const y = cy + Math.sin((a * Math.PI) / 8) * r;
      if (x >= 0 && y >= 0 && x + box.width <= pageW && y + box.height <= pageH && fits(x, y))
        return { x, y };
    }
  }
  return null;
}

export interface Guide {
  axis: 'v' | 'h';
  pos: number;
}

/** Pulls a moving box onto edges and centres of other boxes and the page centre. */
export function snap(box: Box, others: Box[], pageW: number, pageH: number, threshold = 4.5) {
  const out = { x: box.x, y: box.y, guides: [] as Guide[] };
  const targetsX = [pageW / 2, ...others.flatMap(o => [o.x, o.x + o.width / 2, o.x + o.width])];
  const targetsY = [pageH / 2, ...others.flatMap(o => [o.y, o.y + o.height / 2, o.y + o.height])];
  const pick = (edges: number[], targets: number[]) => {
    let best: { delta: number; pos: number } | null = null;
    for (const e of edges) {
      for (const t of targets) {
        const d = t - e;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.delta)))
          best = { delta: d, pos: t };
      }
    }
    return best;
  };
  const dx = pick([box.x, box.x + box.width / 2, box.x + box.width], targetsX);
  const dy = pick([box.y, box.y + box.height / 2, box.y + box.height], targetsY);
  if (dx) {
    out.x += dx.delta;
    out.guides.push({ axis: 'v', pos: dx.pos });
  }
  if (dy) {
    out.y += dy.delta;
    out.guides.push({ axis: 'h', pos: dy.pos });
  }
  return out;
}

const CUES: { pattern: RegExp; type: FieldType }[] = [
  { pattern: /\b(signature|sign here)\b|التوقيع|توقيع/i, type: 'Signature' },
  { pattern: /\binitials?\b|الأحرف الأولى/i, type: 'Initials' },
  { pattern: /\bstamp\b|\bseal\b|الختم|ختم/i, type: 'Stamp' },
  { pattern: /\bhijri\b|هجري/i, type: 'HijriDate' },
  { pattern: /\bdate\b|التاريخ/i, type: 'SignDate' },
  { pattern: /\b(full )?name\b|الاسم/i, type: 'FullName' },
  { pattern: /\bjob title\b|المسمى الوظيفي|المنصب/i, type: 'JobTitle' },
  { pattern: /\bcompany\b|الشركة|المؤسسة/i, type: 'Company' },
  { pattern: /\be-?mail\b|البريد/i, type: 'Email' },
  { pattern: /\b(mobile|phone)\b|الجوال|الهاتف/i, type: 'Mobile' },
];

/** The field type a short label line asks for. Long sentences don't count. */
export function detectCue(text: string): FieldType | null {
  const t = text.trim();
  if (!/[:：_…]|\.{4,}/.test(t) && t.length > 24) return null;
  return CUES.find(c => c.pattern.test(t))?.type ?? null;
}
