import { TafqeetLang, Gender } from './tafqeet.enum';

export { TafqeetLang };

/**
 * Tafqeet: an amount written in words, in Arabic (with the counted noun's grammar) and English,
 * for Saudi riyals and halalas or as a plain number.
 */
export interface TafqeetOptions {
  lang: TafqeetLang;
  /** SAR adds riyals and halalas and the closing "only"; null writes the number alone. */
  currency?: 'SAR' | null;
}

/** The largest whole amount written out: just under a quadrillion. */
export const TAFQEET_MAX = 999_999_999_999_999;

const AR_DIGITS = /[٠-٩]/g;
const FA_DIGITS = /[۰-۹]/g;

/**
 * A number typed or selected in the document: Arabic-Indic or Persian digits, `,` `٬` or spaces
 * between thousands, `.` or `٫` before decimals. Null when the text is not one amount.
 */
export function parseAmount(text: string): number | null {
  let s = text
    .trim()
    .replace(AR_DIGITS, d => String(d.charCodeAt(0) - 0x0660))
    .replace(FA_DIGITS, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/(?:SAR|SR|ر\.?\s?س\.?|ريال(?:اً|ا)?(?:\s+سعودي)?|riyals?)/gi, '')
    .trim();
  if (!/^\d{1,3}(?:[,٬   ]\d{3})*(?:\.\d+)?$|^\d+(?:\.\d+)?$/.test(s)) return null;
  s = s.replace(/[,٬   ]/g, '');
  const n = Number(s);
  return Number.isFinite(n) && n <= TAFQEET_MAX ? n : null;
}

/** Whole riyals and halalas, the halalas rounded to two places. */
function split(amount: number): [number, number] {
  const cents = Math.round(Math.abs(amount) * 100);
  return [Math.floor(cents / 100), cents % 100];
}

export function tafqeet(amount: number, o: TafqeetOptions): string {
  const currency = o.currency === undefined ? 'SAR' : o.currency;
  return o.lang === TafqeetLang.Ar ? tafqeetAr(amount, currency) : tafqeetEn(amount, currency);
}

// ---- Arabic ----

const ONES_M = [
  '',
  'واحد',
  'اثنان',
  'ثلاثة',
  'أربعة',
  'خمسة',
  'ستة',
  'سبعة',
  'ثمانية',
  'تسعة',
  'عشرة',
];
const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع', 'عشر'];
const TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = [
  '',
  'مئة',
  'مئتان',
  'ثلاثمئة',
  'أربعمئة',
  'خمسمئة',
  'ستمئة',
  'سبعمئة',
  'ثمانمئة',
  'تسعمئة',
];

/** A counted noun's forms: one, two, three to ten, the accusative tamyiz of 11 to 99, and its construct dual. */
interface Noun {
  one: string;
  two: string;
  twoConstruct: string;
  plural: string;
  accusative: string;
  gender: Gender;
}

const SCALES: Noun[] = [
  {
    one: 'ألف',
    two: 'ألفان',
    twoConstruct: 'ألفا',
    plural: 'آلاف',
    accusative: 'ألفاً',
    gender: Gender.M,
  },
  {
    one: 'مليون',
    two: 'مليونان',
    twoConstruct: 'مليونا',
    plural: 'ملايين',
    accusative: 'مليوناً',
    gender: Gender.M,
  },
  {
    one: 'مليار',
    two: 'ملياران',
    twoConstruct: 'مليارا',
    plural: 'مليارات',
    accusative: 'ملياراً',
    gender: Gender.M,
  },
  {
    one: 'تريليون',
    two: 'تريليونان',
    twoConstruct: 'تريليونا',
    plural: 'تريليونات',
    accusative: 'تريليوناً',
    gender: Gender.M,
  },
];

const RIYAL: Noun = {
  one: 'ريال سعودي',
  two: 'ريالان سعوديان',
  twoConstruct: 'ريالا',
  plural: 'ريالات سعودية',
  accusative: 'ريالاً سعودياً',
  gender: Gender.M,
};
const HALALA: Noun = {
  one: 'هللة',
  two: 'هللتان',
  twoConstruct: 'هللتا',
  plural: 'هللات',
  accusative: 'هللة',
  gender: Gender.F,
};

/** 1 to 99 for a noun of the given gender: numbers 3 to 10 take the opposite gender's form. */
function belowHundred(n: number, g: Gender): string {
  const ones = g === Gender.M ? ONES_M : ONES_F;
  if (n <= 10) return ones[n];
  if (n < 20) {
    if (n === 11) return g === Gender.M ? 'أحد عشر' : 'إحدى عشرة';
    if (n === 12) return g === Gender.M ? 'اثنا عشر' : 'اثنتا عشرة';
    return `${ones[n - 10]} ${g === Gender.M ? 'عشر' : 'عشرة'}`;
  }
  const unit = n % 10;
  const tens = TENS[Math.floor(n / 10)];
  if (!unit) return tens;
  const first = unit === 1 ? (g === Gender.M ? 'واحد' : 'إحدى') : ones[unit];
  return `${first} و${tens}`;
}

/** The hundreds word; 200 joined straight to a noun is the construct مئتا. */
function hundredsWord(h: number, construct: boolean): string {
  return h === 2 && construct ? 'مئتا' : HUNDREDS[h];
}

const join = (parts: string[]) => parts.filter(Boolean).join(' و');

/**
 * `count` (1 to 999) of `noun`. `bare` writes the number alone (no noun after it), `construct`
 * means the noun is followed straight by another noun it governs (ألف ريال), so a tamyiz drops its
 * tanween and a dual its nun.
 */
function counted(count: number, noun: Noun, construct: boolean): string {
  const h = Math.floor(count / 100);
  const r = count % 100;
  const dual = construct ? noun.twoConstruct : noun.two;
  if (!h) {
    if (r === 1)
      return noun === RIYAL || noun === HALALA
        ? `${noun.one} ${noun.gender === Gender.M ? 'واحد' : 'واحدة'}`
        : noun.one;
    if (r === 2) return dual;
    if (r <= 10) return `${belowHundred(r, noun.gender)} ${noun.plural}`;
    return `${belowHundred(r, noun.gender)} ${construct ? noun.one : noun.accusative}`;
  }
  if (!r) return `${hundredsWord(h, true)} ${noun.one}`;
  const lead = HUNDREDS[h];
  if (r <= 2) return `${join([lead, belowHundred(r, noun.gender)])} ${noun.one}`;
  if (r <= 10) return `${join([lead, belowHundred(r, noun.gender)])} ${noun.plural}`;
  return `${join([lead, belowHundred(r, noun.gender)])} ${construct ? noun.one : noun.accusative}`;
}

/** A whole number in words with scale words; `last` is the noun the units count, if any. */
function arabicWhole(n: number, last: Noun | null): string {
  if (n === 0) return 'صفر';
  const groups: number[] = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) groups.push(x % 1000);
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 1; i--) {
    const g = groups[i];
    if (!g) continue;
    const rest = groups.slice(0, i).some(x => x > 0);
    // A scale word with nothing after it governs the noun that follows (ألف ريال), or ends the number.
    const construct = !rest && !!last;
    parts.push(counted(g, SCALES[i - 1], construct));
  }
  const units = groups[0];
  if (units) parts.push(last ? counted(units, last, false) : bareGroup(units));
  else if (last) parts[parts.length - 1] += ` ${last.one}`;
  return join(parts);
}

/** 1 to 999 with no noun after it. */
function bareGroup(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return join([h ? HUNDREDS[h] : '', r ? belowHundred(r, Gender.M) : '']);
}

function tafqeetAr(amount: number, currency: 'SAR' | null): string {
  const [whole, halalas] = split(amount);
  if (!currency) {
    const words = arabicWhole(whole, null);
    return halalas ? `${words} فاصلة ${bareGroup(halalas)} من مئة` : words;
  }
  let text: string;
  if (!whole && halalas) text = counted(halalas, HALALA, false);
  else {
    text = whole ? arabicWhole(whole, RIYAL) : `صفر ${RIYAL.one}`;
    if (halalas) text += ` و${counted(halalas, HALALA, false)}`;
  }
  return `${text} فقط لا غير`;
}

// ---- English ----

const EN_ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
const EN_SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];

function enGroup(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${EN_ONES[h]} hundred`);
  if (r)
    parts.push(
      r < 20 ? EN_ONES[r] : EN_TENS[Math.floor(r / 10)] + (r % 10 ? `-${EN_ONES[r % 10]}` : '')
    );
  return parts.join(' ');
}

function englishWhole(n: number): string {
  if (n === 0) return 'zero';
  const parts: string[] = [];
  let scale = 0;
  for (let x = n; x > 0; x = Math.floor(x / 1000), scale++) {
    const g = x % 1000;
    if (g) parts.unshift(EN_SCALES[scale] ? `${enGroup(g)} ${EN_SCALES[scale]}` : enGroup(g));
  }
  return parts.join(' ');
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function tafqeetEn(amount: number, currency: 'SAR' | null): string {
  const [whole, halalas] = split(amount);
  if (!currency)
    return capital(
      halalas
        ? `${englishWhole(whole)} point ${String(halalas)
            .padStart(2, '0')
            .split('')
            .map(d => EN_ONES[+d] || 'zero')
            .join(' ')}`
        : englishWhole(whole)
    );
  const riyals = `${englishWhole(whole)} Saudi ${whole === 1 ? 'Riyal' : 'Riyals'}`;
  const cents = halalas ? `${englishWhole(halalas)} ${halalas === 1 ? 'Halala' : 'Halalas'}` : '';
  const text = !whole && halalas ? cents : cents ? `${riyals} and ${cents}` : riyals;
  return `${capital(text)} only`;
}
