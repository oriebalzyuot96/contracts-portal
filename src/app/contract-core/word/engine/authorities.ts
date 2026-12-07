/**
 * Word's Table of Authorities (References > Mark Citation, Insert Table of Authorities). A citation is
 * a hidden TA field: the first one of an authority carries the long citation (\l), the short one (\s)
 * and its category (\c); later ones carry only \s and point back at it. The table is a TOA field for
 * one category (\c), with the category heading (\h) and "passim" for five pages or more (\p).
 */
import { Paragraph } from './model';
import { make, withProp } from './xml';
import { isArabic, RTL_RUN, styledParagraph, switchArg, textInline } from './references';
import { AuthorityCategory } from './authorities.enum';

export { AuthorityCategory };

export const AUTHORITY_CATEGORIES: readonly AuthorityCategory[] = [
  AuthorityCategory.Cases,
  AuthorityCategory.Statutes,
  AuthorityCategory.Other,
  AuthorityCategory.Rules,
  AuthorityCategory.Treatises,
  AuthorityCategory.Regulations,
  AuthorityCategory.Constitutional,
];

/** The heading the table prints over a category, in the table's own language. */
const HEADINGS: Record<AuthorityCategory, { en: string; ar: string }> = {
  [AuthorityCategory.Cases]: { en: 'Cases', ar: 'القضايا' },
  [AuthorityCategory.Statutes]: { en: 'Statutes', ar: 'الأنظمة' },
  [AuthorityCategory.Other]: { en: 'Other Authorities', ar: 'مراجع أخرى' },
  [AuthorityCategory.Rules]: { en: 'Rules', ar: 'القواعد' },
  [AuthorityCategory.Treatises]: { en: 'Treatises', ar: 'المؤلفات الفقهية' },
  [AuthorityCategory.Regulations]: { en: 'Regulations', ar: 'اللوائح' },
  [AuthorityCategory.Constitutional]: { en: 'Constitutional Provisions', ar: 'الأحكام الدستورية' },
};

export const authorityHeading = (c: AuthorityCategory, arabic: boolean) =>
  HEADINGS[c][arabic ? 'ar' : 'en'];

export interface AuthorityMark {
  /** The citation as the table prints it. */
  long: string;
  /** The short form later citations of the same authority use; the long one when left empty. */
  short: string;
  category: AuthorityCategory;
}

const clean = (s: string) => s.replace(/["\\]/g, '').replace(/\s+/g, ' ').trim();

const categoryOf = (n: number): AuthorityCategory =>
  AUTHORITY_CATEGORIES.includes(n) ? n : AuthorityCategory.Cases;

export function taCode(mark: AuthorityMark): string {
  const long = clean(mark.long);
  return `TA \\l "${long}" \\s "${clean(mark.short) || long}" \\c ${mark.category}`;
}

/** A later citation of an authority already marked: only its short form. */
export const taShortCode = (short: string) => `TA \\s "${clean(short)}"`;

export interface AuthorityRef {
  long: string | null;
  short: string;
  category: AuthorityCategory | null;
}

export function readTa(code: string): AuthorityRef | null {
  if (!/^\s*TA\b/i.test(code)) return null;
  const long = switchArg(code, 'l');
  const short = switchArg(code, 's') ?? long;
  if (!short) return null;
  const c = switchArg(code, 'c');
  return { long, short, category: long === null ? null : categoryOf(Number(c ?? 1)) };
}

export const toaCode = (category: AuthorityCategory) => `TOA \\h \\c "${category}" \\p`;

export const isToaCode = (code: string) => /^\s*TOA\b/i.test(code);

export const toaCategory = (code: string): AuthorityCategory =>
  categoryOf(Number(switchArg(code, 'c') ?? 1));

const hasSwitch = (code: string, name: string) =>
  new RegExp(`\\\\${name}(?=\\s|$)`, 'i').test(code);

export interface AuthorityEntry extends AuthorityRef {
  page: number;
}

export interface AuthorityItem {
  text: string;
  pages: number[];
}

const AR = new Intl.Collator('ar');
const EN = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/**
 * The authorities of one category: each long citation once, with the pages of every citation that
 * names it in full or by its short form, sorted Arabic first when `arabicFirst`.
 */
export function buildAuthorities(
  entries: AuthorityEntry[],
  category: AuthorityCategory,
  arabicFirst: boolean
): AuthorityItem[] {
  const byShort = new Map<
    string,
    { text: string; category: AuthorityCategory; pages: Set<number> }
  >();
  const key = (s: string) => s.toLocaleLowerCase();
  for (const e of entries) {
    if (e.long === null || e.category === null) continue;
    const hit = byShort.get(key(e.short));
    if (hit) hit.pages.add(e.page);
    else
      byShort.set(key(e.short), { text: e.long, category: e.category, pages: new Set([e.page]) });
  }
  for (const e of entries) if (e.long === null) byShort.get(key(e.short))?.pages.add(e.page);
  const items = [...byShort.values()]
    .filter(x => x.category === category)
    .map(x => ({ text: x.text, pages: [...x.pages].sort((a, b) => a - b) }));
  const ar = items.filter(x => isArabic(x.text)).sort((a, b) => AR.compare(a.text, b.text));
  const en = items.filter(x => !isArabic(x.text)).sort((a, b) => EN.compare(a.text, b.text));
  return arabicFirst ? [...ar, ...en] : [...en, ...ar];
}

/** The categories that have at least one authority marked, in Word's order. */
export function usedAuthorityCategories(entries: AuthorityRef[]): AuthorityCategory[] {
  const used = new Set(entries.map(e => e.category));
  return AUTHORITY_CATEGORIES.filter(c => used.has(c));
}

const PASSIM_FROM = 5;

/**
 * The paragraphs of a TOA result: the category heading when the code asks for it, then one entry per
 * authority with its pages after a dot leader ("passim" from five pages on when the code has \p).
 */
export function authorityParagraphs(
  code: string,
  items: AuthorityItem[],
  o: { arabic: boolean; widthTwips: number; heading: string | null; entry: string | null }
): Paragraph[] {
  if (!items.length) return [];
  const out: Paragraph[] = [];
  if (hasSwitch(code, 'h')) {
    const head = styledParagraph(o.heading, o.arabic, pPr =>
      o.heading ? pPr : withProp(pPr, 'pPr', 'keepNext', make('keepNext'))
    );
    head.inlines.push({
      ...textInline(authorityHeading(toaCategory(code), o.arabic)),
      rPr: withProp(o.arabic ? RTL_RUN() : null, 'rPr', 'b', make('b')),
    });
    out.push(head);
  }
  const passim = hasSwitch(code, 'p');
  for (const item of items) {
    const rtl = o.arabic || isArabic(item.text);
    const p = styledParagraph(o.entry, rtl, pPr => {
      const tabs = make('tabs');
      tabs.appendChild(make('tab', { val: 'right', leader: 'dot', pos: String(o.widthTwips) }));
      const withTabs = withProp(pPr, 'pPr', 'tabs', tabs);
      return o.entry
        ? withTabs
        : withProp(withTabs, 'pPr', 'ind', make('ind', { left: '240', hanging: '240' }));
    });
    const pages =
      passim && item.pages.length >= PASSIM_FROM
        ? rtl
          ? 'في مواضع متعددة'
          : 'passim'
        : item.pages.join(rtl ? '، ' : ', ');
    p.inlines.push(
      textInline(item.text),
      { kind: 'tab', rPr: null, wrap: null },
      textInline(pages)
    );
    out.push(p);
  }
  return out;
}
