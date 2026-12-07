import type { DictationLang } from './dictation-text';
import type { Editor } from './editor';
import { cachedParagraphText, Paragraph, walkParagraphs } from './model';
import { foldSpoken, stripMarks } from './spoken-fold';
import { spokenNumbers } from './spoken-numbers';

/** What voice commands point at in the document: a page or clause by number, a placeholder by name, the words to replace. */

const ARABIC_ORDINALS = ['اول', 'ثاني', 'ثالث', 'رابع', 'خامس', 'سادس', 'سابع', 'ثامن', 'تاسع', 'عاشر'];
const ARABIC_CARDINALS: [string[], number][] = [
  [['واحد', 'واحده'], 1], [['اثنين', 'اثنان', 'اثنتين', 'اثنتان'], 2], [['ثلاث', 'ثلاثه'], 3], [['اربع', 'اربعه'], 4],
  [['خمس', 'خمسه'], 5], [['ست', 'سته'], 6], [['سبع', 'سبعه'], 7], [['ثمان', 'ثماني', 'ثمانيه'], 8], [['تسع', 'تسعه'], 9],
  [['عشر', 'عشره'], 10], [['حادي', 'احد'], 1],
];
const ENGLISH_WORDS: [string[], number][] = [
  [['one', 'first'], 1], [['two', 'second', 'to', 'too'], 2], [['three', 'third'], 3], [['four', 'fourth', 'for'], 4],
  [['five', 'fifth'], 5], [['six', 'sixth'], 6], [['seven', 'seventh'], 7], [['eight', 'eighth'], 8], [['nine', 'ninth'], 9],
  [['ten', 'tenth'], 10], [['eleven', 'eleventh'], 11], [['twelve', 'twelfth'], 12],
];
const FILLER = new Set(['رقم', 'number', 'no', 'the']);
const toWestern = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** One Arabic word as a number from one to ten: an ordinal («الثالث», «الثالثة») or a cardinal («ثلاثة»). */
function arabicWord(word: string): number | null {
  const bare = word.replace(/^(?:وال|ال|لل|ل)/, '').replace(/[هي]$/, '');
  const ordinal = ARABIC_ORDINALS.findIndex((o) => o === bare || o === word.replace(/^(?:ال|لل)/, ''));
  if (ordinal >= 0) return ordinal + 1;
  const plain = word.replace(/^(?:ال|لل)/, '');
  return ARABIC_CARDINALS.find(([forms]) => forms.includes(plain) || forms.includes(bare))?.[1] ?? null;
}

/**
 * The number a spoken page or clause reference names: digits in any script («٥», "5"), an
 * Arabic ordinal or cardinal («الثالث», «الحادي عشر»), an English word ("third", "five") or a
 * longer spoken number. Null when there is none.
 */
export function spokenIndex(text: string, lang: DictationLang): number | null {
  const tokens = foldSpoken(stripMarks(toWestern(text))).replace(/[():.,،؛\-–—]/g, ' ').split(/\s+/).filter((t) => t && !FILLER.has(t));
  if (!tokens.length) return null;
  const digits = /^\d+$/.exec(tokens[0]);
  if (digits) return +tokens[0] || null;
  if (lang === 'ar-SA') {
    const first = arabicWord(tokens[0]);
    const teen = tokens[1] && /^(?:ال)?عشر[هي]?$/.test(tokens[1]);
    if (first !== null) return teen ? first + 10 : first;
  } else {
    const hit = ENGLISH_WORDS.find(([forms]) => forms.includes(tokens[0]));
    if (hit && tokens.length === 1) return hit[1];
  }
  const spoken = spokenNumbers(tokens.join(' '), lang).replace(/,/g, '');
  const n = /^(\d+)/.exec(spoken);
  return n ? +n[1] || null : null;
}

/**
 * The two halves of «استبدل الشركة بالمؤسسة» / "replace company with firm": what to find and
 * what to write. In Arabic «بـ» is a separate word or the first letter of the new text.
 */
export function splitReplace(spoken: string, lang: DictationLang): { find: string; write: string } | null {
  const words = spoken.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const pair = (at: number, write: string[]) => {
    const find = words.slice(0, at).join(' ');
    const text = write.join(' ');
    return find && text ? { find, write: text } : null;
  };
  if (lang === 'en-US') {
    const at = words.findIndex((w, i) => i > 0 && /^(with|by)$/i.test(w));
    return at > 0 ? pair(at, words.slice(at + 1)) : null;
  }
  const alone = words.findIndex((w, i) => i > 0 && i < words.length - 1 && /^بـ?$/.test(w));
  if (alone > 0) return pair(alone, words.slice(alone + 1));
  const joined = words.findIndex((w, i) => i > 0 && /^بـ?\S/.test(w));
  if (joined > 0) return pair(joined, [words[joined].replace(/^بـ?/, ''), ...words.slice(joined + 1)]);
  return null;
}

const PARTIES: Record<string, Record<DictationLang, string>> = {
  first_party: { 'ar-SA': 'الطرف الأول', 'en-US': 'first party' },
  second_party: { 'ar-SA': 'الطرف الثاني', 'en-US': 'second party' },
};
const PARTY_FIELDS: Record<string, Record<DictationLang, string[]>> = {
  name: { 'ar-SA': ['اسم'], 'en-US': ['name'] },
  id: { 'ar-SA': ['رقم هوية', 'هوية'], 'en-US': ['id', 'id number'] },
  cr: { 'ar-SA': ['سجل', 'رقم سجل'], 'en-US': ['cr', 'commercial registration'] },
  address: { 'ar-SA': ['عنوان'], 'en-US': ['address'] },
  email: { 'ar-SA': ['بريد', 'إيميل'], 'en-US': ['email'] },
  mobile: { 'ar-SA': ['جوال', 'رقم جوال'], 'en-US': ['mobile', 'phone'] },
};
const CONTRACT_FIELDS: Record<string, Record<DictationLang, string[]>> = {
  'contract.number': { 'ar-SA': ['رقم العقد'], 'en-US': ['contract number'] },
  'contract.date': { 'ar-SA': ['تاريخ العقد'], 'en-US': ['contract date'] },
  'contract.start_date': { 'ar-SA': ['تاريخ البداية', 'تاريخ بداية العقد'], 'en-US': ['start date'] },
  'contract.end_date': { 'ar-SA': ['تاريخ النهاية', 'تاريخ نهاية العقد'], 'en-US': ['end date'] },
  'contract.value': { 'ar-SA': ['قيمة العقد'], 'en-US': ['contract value'] },
  'contract.city': { 'ar-SA': ['المدينة', 'مدينة العقد'], 'en-US': ['city', 'contract city'] },
};

/**
 * The names a business placeholder is said by, in Arabic and English whatever the screen's
 * language: «اسم الطرف الأول», "first party name", "name of first party".
 */
export function spokenPlaceholderNames(key: string): string[] {
  if (CONTRACT_FIELDS[key]) return [...CONTRACT_FIELDS[key]['ar-SA'], ...CONTRACT_FIELDS[key]['en-US']];
  const [party, field] = key.split('.');
  const p = PARTIES[party];
  const f = PARTY_FIELDS[field];
  if (!p || !f) return [];
  return [
    ...f['ar-SA'].map((w) => `${w} ${p['ar-SA']}`),
    ...f['en-US'].flatMap((w) => [`${p['en-US']} ${w}`, `${w} of ${p['en-US']}`, `${w} of the ${p['en-US']}`]),
  ];
}

export interface FillChoice {
  key: string;
  names: string[];
}

const nameWords = (s: string) => foldSpoken(stripMarks(s)).replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The placeholder a phrase starts with and the value said after it: «اسم الطرف الأول أحمد محمد»
 * fills first_party.name with «أحمد محمد». The longest name wins; null when no name starts the
 * phrase or nothing follows it.
 */
export function matchFill(phrase: string, choices: FillChoice[]): { key: string; value: string } | null {
  const said = stripMarks(phrase).trim();
  const folded = foldSpoken(said).replace(/[._]/g, ' ');
  let best: { key: string; length: number } | null = null;
  for (const c of choices) {
    for (const n of c.names) {
      const name = nameWords(n);
      if (!name || (best && best.length >= name.length)) continue;
      if (folded.startsWith(name) && /^[\s:،,]/u.test(folded.slice(name.length))) best = { key: c.key, length: name.length };
    }
  }
  if (!best) return null;
  const value = said.slice(best.length).replace(/^[\s:،,]+/, '').trim();
  return value ? { key: best.key, value } : null;
}

const AR_CLAUSE = /^(?:ال)?(?:بند|ماده|فقره)\s+(.+)$/;
const EN_CLAUSE = /^(?:clause|article|section)\s+(.+)$/;
const MANUAL_NUMBER = /^(\d+)\s*[.)\-–](?!\d)/;

/** The number a paragraph's own words give it as a clause: «البند الثالث», "Article 3", "3. ". */
const labelMemo = new Map<string, number | null>();

export function clauseLabel(text: string): number | null {
  const known = labelMemo.get(text);
  if (known !== undefined) return known;
  const label = readClauseLabel(text);
  if (labelMemo.size >= 4096) labelMemo.clear();
  labelMemo.set(text, label);
  return label;
}

function readClauseLabel(text: string): number | null {
  const t = foldSpoken(stripMarks(toWestern(text))).trim();
  const manual = MANUAL_NUMBER.exec(t);
  if (manual) return +manual[1] || null;
  const ar = AR_CLAUSE.exec(t);
  if (ar) return spokenIndex(ar[1].split(/\s+/).slice(0, 2).join(' '), 'ar-SA');
  const en = EN_CLAUSE.exec(t);
  return en ? spokenIndex(en[1].split(/\s+/)[0], 'en-US') : null;
}

const labels = new WeakMap<Paragraph, { rev: number; inlines: unknown; label: number | null }>();

/** The clause number of a paragraph, kept until the paragraph changes. */
function labelOf(p: Paragraph): number | null {
  const hit = labels.get(p);
  if (hit && hit.rev === p.rev && hit.inlines === p.inlines) return hit.label;
  const label = clauseLabel(cachedParagraphText(p));
  labels.set(p, { rev: p.rev, inlines: p.inlines, label });
  return label;
}

/**
 * Where each clause of a contract starts, in order: paragraphs that name themselves as clauses
 * («البند الأول», "Article 2"), else the top-level headings, else the top level of numbered lists.
 */
export function clauseStarts(editor: Editor): Paragraph[] {
  const list = editor.paragraphs();
  const labelled = list.filter((p) => labelOf(p) !== null);
  if (labelled.length) return labelled;
  const heads = editor.headings();
  if (heads.length) {
    const top = Math.min(...heads.map((h) => h.level));
    const ids = new Set(heads.filter((h) => h.level === top).map((h) => h.pid));
    return list.filter((p) => ids.has(p.id));
  }
  const labels = editor.doc.numbering.computeLabels(editor.doc.body, editor.doc.styles);
  return list.filter((p) => {
    const label = labels.get(p);
    return !!label && label.numFmt !== 'bullet' && (editor.doc.styles.para(p.pPr).ilvl ?? 0) === 0 && !!cachedParagraphText(p).trim();
  });
}

/** Clause n: the one that names itself n, else the n-th clause start. */
export function findClause(editor: Editor, n: number): Paragraph | null {
  const starts = clauseStarts(editor);
  return starts.find((p) => labelOf(p) === n) ?? starts[n - 1] ?? null;
}

/** The clause start the paragraph falls under (itself when it starts one), or null before the first. */
export function clauseAt(editor: Editor, pid: number): Paragraph | null {
  const list = editor.paragraphs();
  const at = list.findIndex((p) => p.id === pid);
  const starts = new Set(clauseStarts(editor));
  for (let i = at; i >= 0; i--) if (starts.has(list[i])) return list[i];
  return null;
}

/** The paragraphs of the clause that starts at `start`, up to the next clause. */
export function clauseParagraphs(editor: Editor, start: Paragraph): Paragraph[] {
  const list = editor.paragraphs();
  const starts = new Set(clauseStarts(editor));
  const from = list.indexOf(start);
  if (from < 0) return [];
  let to = from + 1;
  while (to < list.length && !starts.has(list[to])) to++;
  return list.slice(from, to);
}

/** The first paragraph of each body table, in order. */
export function tableStarts(editor: Editor): Paragraph[] {
  const out: Paragraph[] = [];
  for (const b of editor.doc.body) {
    if (b.type !== 'tbl') continue;
    const first = walkParagraphs([b]).next();
    if (!first.done) out.push(first.value);
  }
  return out;
}
