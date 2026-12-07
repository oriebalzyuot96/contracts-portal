import { Paragraph } from './model';
import { make, withProp } from './xml';
import { isArabic, RTL_RUN, styledParagraph, switchArg, textInline } from './references';

export interface IndexMark {
  main: string;
  sub: string | null;
  /** Word's Cross-reference option: text such as "See contracts" shown in place of the page number. */
  see?: string | null;
}

const clean = (s: string) => s.replace(/["\\]/g, '').replace(/:/g, '\\:').trim();

/**
 * ` XE "Main:Sub" `: a colon separates the levels, so one inside an entry is escaped. A cross-reference
 * goes in the \t switch.
 */
export function xeCode(mark: IndexMark): string {
  const sub = mark.sub?.trim();
  const see = mark.see?.replace(/["\\]/g, '').trim();
  return `XE "${clean(mark.main)}${sub ? ':' + clean(sub) : ''}"${see ? ` \\t "${see}"` : ''}`;
}

export function readXe(code: string): (IndexMark & { see: string | null }) | null {
  const m = /^\s*XE\s+"((?:[^"\\]|\\.)*)"/i.exec(code);
  if (!m) return null;
  const parts = m[1].split(/(?<!\\):/).map(s => s.replace(/\\(.)/g, '$1').trim());
  if (!parts[0]) return null;
  return { main: parts[0], sub: parts[1] || null, see: switchArg(code, 't') };
}

export interface IndexEntry extends IndexMark {
  page: number;
  see?: string | null;
}

export interface IndexItem {
  text: string;
  pages: number[];
  see: string | null;
  subs: { text: string; pages: number[]; see: string | null }[];
}

export interface IndexGroup {
  script: 'ar' | 'en';
  letter: string;
  items: IndexItem[];
}

const AR = new Intl.Collator('ar');
const EN = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** The letter an entry files under: Arabic alef forms count as alef, Latin letters as capitals. */
function headLetter(text: string): string {
  const c = [...text.trim()][0] ?? '#';
  if (/[أإآٱ]/.test(c)) return 'ا';
  if (/\p{L}/u.test(c)) return c.toLocaleUpperCase('en');
  return '#';
}

/**
 * The index: Arabic entries sorted with Arabic collation and the rest with English collation, each
 * script in its own run of letter groups (Arabic first when `arabicFirst`); one entry per main text,
 * page numbers merged and sorted, subentries under it.
 */
export function buildIndex(entries: IndexEntry[], arabicFirst: boolean): IndexGroup[] {
  interface Target {
    pages: number[];
    see: string | null;
  }
  const byMain = new Map<string, IndexItem>();
  const subsOf = new Map<IndexItem, Map<string, IndexItem['subs'][number]>>();
  const pagesOf = new Map<Target, Set<number>>();
  for (const e of entries) {
    const key = e.main.toLocaleLowerCase();
    let item = byMain.get(key);
    if (!item) {
      byMain.set(key, (item = { text: e.main, pages: [], see: null, subs: [] }));
      subsOf.set(item, new Map());
    }
    let target: Target = item;
    if (e.sub) {
      const subs = subsOf.get(item)!;
      const subKey = e.sub.toLocaleLowerCase();
      let sub = subs.get(subKey);
      if (!sub) {
        item.subs.push((sub = { text: e.sub, pages: [], see: null }));
        subs.set(subKey, sub);
      }
      target = sub;
    }
    if (e.see) target.see = e.see;
    else {
      let pages = pagesOf.get(target);
      if (!pages) pagesOf.set(target, (pages = new Set()));
      if (!pages.has(e.page)) {
        pages.add(e.page);
        target.pages.push(e.page);
      }
    }
  }
  const items = [...byMain.values()];
  for (const i of items) {
    i.pages.sort((a, b) => a - b);
    for (const s of i.subs) s.pages.sort((a, b) => a - b);
  }
  const arabic = new Map<string, boolean>();
  const isAr = (text: string): boolean => {
    let v = arabic.get(text);
    if (v === undefined) arabic.set(text, (v = isArabic(text)));
    return v;
  };
  const groups: IndexGroup[] = [];
  const scripts: ('ar' | 'en')[] = arabicFirst ? ['ar', 'en'] : ['en', 'ar'];
  for (const script of scripts) {
    const coll = script === 'ar' ? AR : EN;
    const mine = items
      .filter(i => isAr(i.text) === (script === 'ar'))
      .sort((a, b) => coll.compare(a.text, b.text));
    for (const i of mine) i.subs.sort((a, b) => (isAr(a.text) ? AR : EN).compare(a.text, b.text));
    for (const i of mine) {
      const letter = headLetter(i.text);
      const last = groups[groups.length - 1];
      if (last && last.script === script && last.letter === letter) last.items.push(i);
      else groups.push({ script, letter, items: [i] });
    }
  }
  return groups;
}

export type IndexColumns = 1 | 2 | 3 | 4;

export interface IndexOptions {
  columns: IndexColumns;
}

export function indexCode(o: IndexOptions, arabic: boolean): string {
  return `INDEX \\h "A" \\c "${o.columns}" \\z "${arabic ? 1025 : 1033}"`;
}

export function readIndexColumns(code: string): IndexColumns {
  const n = Number(switchArg(code, 'c'));
  return n === 2 || n === 3 || n === 4 ? n : 1;
}

const pagesText = (pages: number[], see: string | null, arabic: boolean) => {
  const comma = arabic ? '، ' : ', ';
  if (see) return `${comma}${see}`;
  return pages.length ? comma + pages.join(comma) : '';
};

/** The paragraphs of an index result: a heading per letter, then entries and indented subentries. */
export function indexParagraphs(
  groups: IndexGroup[],
  styles: { heading: string | null; level1: string | null; level2: string | null }
): Paragraph[] {
  const out: Paragraph[] = [];
  for (const g of groups) {
    const ar = g.script === 'ar';
    const head = styledParagraph(styles.heading, ar, pPr =>
      styles.heading ? pPr : withProp(pPr, 'pPr', 'keepNext', make('keepNext'))
    );
    head.inlines.push({
      ...textInline(g.letter),
      rPr: withProp(ar ? RTL_RUN() : null, 'rPr', 'b', make('b')),
    });
    out.push(head);
    for (const item of g.items) {
      const p = styledParagraph(styles.level1, ar);
      p.inlines.push(textInline(item.text + pagesText(item.pages, item.see, ar)));
      out.push(p);
      for (const s of item.subs) {
        const sp = styledParagraph(styles.level2, ar, pPr =>
          styles.level2 ? pPr : withProp(pPr, 'pPr', 'ind', make('ind', { left: '240' }))
        );
        sp.inlines.push(textInline(s.text + pagesText(s.pages, s.see, ar)));
        out.push(sp);
      }
    }
  }
  return out;
}
