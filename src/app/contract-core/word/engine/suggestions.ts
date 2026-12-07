import { dateFormat } from './intl-cache';
import { parseAmount } from './tafqeet';
import { normalizeArabic } from './completion';
import { SuggestionKind } from './suggestions.enum';

export { SuggestionKind };

/**
 * Smart suggestions: what the text just typed before the caret could become, at most one at a time.
 * Each trigger only looks at the caret's paragraph and a few facts about the document.
 */
export interface Suggestion {
  kind: SuggestionKind;
  /** The range of the paragraph it acts on. */
  start: number;
  end: number;
  /** The amount, date, clause number, heading, term or repeated value it is about. */
  value: string;
  /** For dates: the same day in the other calendar, ready to insert. */
  converted?: string;
}

export interface SuggestionContext {
  /** Text of the caret's paragraph and the caret offset in it. */
  text: string;
  caret: number;
  isHeading: boolean;
  /** The heading is new since the table of contents was last built. */
  headingNew: boolean;
  hasToc: boolean;
  inDefinitions: boolean;
  /** Bold terms of the paragraph, by range. */
  boldRanges?: readonly [number, number][];
  /** Index entries already marked, folded. */
  indexed?: ReadonlySet<string>;
  /** How many times a value appears in the document. */
  occurrences: (value: string) => number;
  /** Kinds dismissed for this spot, which stay quiet. */
  dismissed?: ReadonlySet<string>;
}

const latin = (s: string) => s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));

/** Gregorian to Umm al-Qura Hijri, as d/m/y numbers. */
export function toHijri(y: number, m: number, d: number): { y: number; m: number; d: number } {
  const parts = dateFormat('en-u-ca-islamic-umalqura-nu-latn', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(new Date(Date.UTC(y, m - 1, d)));
  const get = (t: string) => parseInt(parts.find(p => p.type === t)?.value ?? '0', 10);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** Umm al-Qura Hijri to Gregorian, found by stepping from an estimate; null for a day the calendar lacks. */
export function toGregorian(
  y: number,
  m: number,
  d: number
): { y: number; m: number; d: number } | null {
  const estimate =
    Date.UTC(622, 6, 16) + ((y - 1) * 354.367 + (m - 1) * 29.53 + (d - 1)) * 86400000;
  for (let offset = -20; offset <= 20; offset++) {
    const t = new Date(estimate + offset * 86400000);
    const h = toHijri(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
    if (h.y === y && h.m === m && h.d === d)
      return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const DATE = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(\s*هـ)?$|(\d{4})-(\d{1,2})-(\d{1,2})$/;

/** A date that ends `text`, with the same day in the other calendar (years 1300-1600 are Hijri). */
export function convertDate(text: string): { start: number; converted: string } | null {
  const t = latin(text);
  const m = DATE.exec(t);
  if (!m) return null;
  const [y, mo, d] = m[3] ? [+m[3], +m[2], +m[1]] : [+m[5], +m[6], +m[7]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const hijri = !!m[4] || (y >= 1300 && y <= 1600);
  if (hijri) {
    const g = toGregorian(y, mo, d);
    return g ? { start: m.index, converted: `${pad(g.d)}/${pad(g.m)}/${g.y}` } : null;
  }
  if (y < 1700 || y > 2200) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1) return null;
  const h = toHijri(y, mo, d);
  return { start: m.index, converted: `${pad(h.d)}/${pad(h.m)}/${h.y} هـ` };
}

const CROSS_REF =
  /(?:(?:انظر|راجع|وفق|وفقاً\s+ل|حسب)\s+(?:البند|المادة|الفقرة)|(?:see|refer\s+to|under|per)\s+(?:clause|article|section))\s+([0-9٠-٩]+)$/i;
const AMOUNT =
  /(?:^|[\s(])([0-9٠-٩][0-9٠-٩,٬]*(?:[.٫][0-9٠-٩]{1,2})?)\s*(?:ريال(?:اً)?|ر\.س|SAR|SR|riyals?)?\s$/i;
const VALUE = /(?:^|\s)(\S{3,40})\s$/;
const QUOTED_END = /[«“"]([^«»“”"\n]{2,60})[»”"]$/;

/** The one suggestion for what was just typed, or null. Earlier triggers win. */
export function suggest(ctx: SuggestionContext): Suggestion | null {
  const before = ctx.text.slice(0, ctx.caret);
  const out = (s: Suggestion): Suggestion | null =>
    ctx.dismissed?.has(`${s.kind}:${s.value}`) ? null : s;

  const ref = CROSS_REF.exec(before);
  if (ref) {
    const r = out({
      kind: SuggestionKind.CrossRef,
      start: ref.index,
      end: before.length,
      value: latin(ref[1]),
    });
    if (r) return r;
  }
  const date = convertDate(before.trimEnd());
  if (date && before.endsWith(' ')) {
    const r = out({
      kind: SuggestionKind.Date,
      start: date.start,
      end: before.trimEnd().length,
      value: before.trimEnd().slice(date.start),
      converted: date.converted,
    });
    if (r) return r;
  }
  const amount = AMOUNT.exec(before);
  if (amount) {
    const n = parseAmount(amount[1]);
    if (n !== null && n >= 100 && !/\d[/.-]\d+[/.-]?$/.test(latin(amount[1]))) {
      const start = before.lastIndexOf(amount[1]);
      const r = out({
        kind: SuggestionKind.Tafqeet,
        start,
        end: start + amount[1].length,
        value: amount[1],
      });
      if (r) return r;
    }
  }
  if (
    ctx.isHeading &&
    ctx.hasToc &&
    ctx.headingNew &&
    ctx.text.trim().length >= 2 &&
    ctx.caret === ctx.text.length
  ) {
    const r = out({
      kind: SuggestionKind.Toc,
      start: 0,
      end: ctx.text.length,
      value: ctx.text.trim(),
    });
    if (r) return r;
  }
  if (ctx.inDefinitions) {
    const q = QUOTED_END.exec(before.trimEnd());
    const bold = ctx.boldRanges?.find(([a, b]) => b === before.trimEnd().length && b - a >= 2);
    const term = q
      ? { start: q.index + 1, end: q.index + 1 + q[1].length, text: q[1] }
      : bold
        ? { start: bold[0], end: bold[1], text: ctx.text.slice(bold[0], bold[1]) }
        : null;
    if (term && !ctx.indexed?.has(normalizeArabic(term.text).toLowerCase())) {
      const r = out({
        kind: SuggestionKind.IndexEntry,
        start: term.start,
        end: term.end,
        value: term.text.trim(),
      });
      if (r) return r;
    }
  }
  const v = VALUE.exec(before);
  if (
    v &&
    !/^\/\*|\*\/$/.test(v[1]) &&
    /[\p{N}@]|\p{Lu}/u.test(v[1]) &&
    ctx.occurrences(v[1]) >= 3
  ) {
    const start = before.length - 1 - v[1].length;
    return out({ kind: SuggestionKind.Variable, start, end: start + v[1].length, value: v[1] });
  }
  return null;
}

/** A placeholder key made from a repeated value: letters and digits joined by underscores. */
export function keyFor(value: string, taken: readonly string[]): string {
  const base =
    latin(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 30) || 'value';
  let key = /^[a-z]/.test(base) ? base : `v_${base}`;
  for (let i = 2; taken.includes(key); i++) key = `${key.replace(/_\d+$/, '')}_${i}`;
  return key;
}
