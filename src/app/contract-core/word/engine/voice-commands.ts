import { dateFormat } from './intl-cache';
import type { DictationLang } from './dictation-text';
import { escapeRegExp, foldSpoken, stripMarks } from './spoken-fold';

/**
 * Editing and insert commands said while dictating, as Word's Dictate takes them: the whole
 * phrase, or its end ("…the fee is due bold that"). The words before a command are typed first.
 */
export type VoiceAction =
  | 'deleteWord' | 'deleteThat' | 'undo' | 'redo' | 'selectParagraph'
  | 'bold' | 'italic' | 'underline' | 'heading1' | 'heading2' | 'normal' | 'bullets' | 'numbers'
  | 'stop' | 'today' | 'hijri' | 'table' | 'pageBreak' | 'variable'
  | 'readClause' | 'readComments' | 'readComment' | 'readPage' | 'readSelection' | 'stopReading'
  | 'goToPage' | 'nextClause' | 'prevClause' | 'docStart' | 'docEnd' | 'nextTable'
  | 'fill' | 'addComment' | 'acceptChange' | 'rejectChange' | 'nextChange' | 'acceptAll' | 'rejectAll'
  | 'find' | 'replace';

/** The headings the help groups the commands under, in the order shown. */
export const VOICE_GROUPS = ['editing', 'formatting', 'inserting', 'reading', 'navigating', 'variables', 'comments', 'review', 'findReplace', 'dictation'] as const;
export type VoiceGroup = (typeof VOICE_GROUPS)[number];

export interface VoiceCommand {
  action: VoiceAction;
  /** The spoken name, for commands that take one ("insert variable contract number"). */
  name?: string;
  /** The value said for a placeholder being filled. */
  value?: string;
}

export interface HeardCommand {
  /** Words said before the command, typed as dictation. */
  before: string;
  command: VoiceCommand;
}

interface Grammar {
  action: VoiceAction;
  group: VoiceGroup;
  say: Record<DictationLang, string[]>;
  /** The rest of the phrase after the words is a name. */
  takesName?: true;
  /** The name may be left out («اقرأ البند» reads the clause at the caret). */
  nameOptional?: true;
  /** Only at the start of a phrase, so ordinary sentences ("…we will find a way") stay text. */
  first?: true;
  /** What the help shows for a command that takes a name. */
  example?: Record<DictationLang, string>;
}

/** The first phrase of each list is the one the help shows. */
const GRAMMAR: Grammar[] = [
  { action: 'deleteWord', group: 'editing', say: { 'ar-SA': ['امسح آخر كلمة', 'احذف آخر كلمة'], 'en-US': ['delete last word', 'delete the last word'] } },
  { action: 'deleteThat', group: 'editing', say: { 'ar-SA': ['امسح ذلك', 'احذف ذلك', 'امسح هذا'], 'en-US': ['delete that', 'scratch that'] } },
  { action: 'undo', group: 'editing', say: { 'ar-SA': ['تراجع'], 'en-US': ['undo', 'undo that'] } },
  { action: 'redo', group: 'editing', say: { 'ar-SA': ['إعادة', 'أعد'], 'en-US': ['redo', 'redo that'] } },
  { action: 'selectParagraph', group: 'editing', say: { 'ar-SA': ['حدد الفقرة', 'تحديد الفقرة'], 'en-US': ['select paragraph', 'select the paragraph'] } },
  { action: 'bold', group: 'formatting', say: { 'ar-SA': ['خط عريض'], 'en-US': ['bold that', 'make that bold'] } },
  { action: 'italic', group: 'formatting', say: { 'ar-SA': ['مائل', 'خط مائل'], 'en-US': ['italic that', 'italicize that'] } },
  { action: 'underline', group: 'formatting', say: { 'ar-SA': ['تسطير', 'تحته خط'], 'en-US': ['underline that'] } },
  { action: 'heading1', group: 'formatting', say: { 'ar-SA': ['عنوان', 'عنوان رئيسي'], 'en-US': ['heading', 'heading one', 'heading 1'] } },
  { action: 'heading2', group: 'formatting', say: { 'ar-SA': ['عنوان فرعي'], 'en-US': ['subheading', 'heading two', 'heading 2'] } },
  { action: 'normal', group: 'formatting', say: { 'ar-SA': ['نص عادي'], 'en-US': ['normal text'] } },
  { action: 'bullets', group: 'formatting', say: { 'ar-SA': ['قائمة نقطية'], 'en-US': ['bullet list', 'bulleted list'] } },
  { action: 'numbers', group: 'formatting', say: { 'ar-SA': ['قائمة مرقمة'], 'en-US': ['numbered list'] } },
  { action: 'stop', group: 'dictation', say: { 'ar-SA': ['توقف عن الإملاء', 'أوقف الإملاء'], 'en-US': ['stop dictating', 'stop dictation'] } },
  { action: 'today', group: 'inserting', say: { 'ar-SA': ['تاريخ اليوم'], 'en-US': ["today's date", 'todays date', 'insert date'] } },
  { action: 'hijri', group: 'inserting', say: { 'ar-SA': ['التاريخ الهجري'], 'en-US': ['hijri date'] } },
  { action: 'table', group: 'inserting', say: { 'ar-SA': ['أدرج جدول', 'إدراج جدول', 'أضف جدول'], 'en-US': ['insert table', 'insert a table'] } },
  { action: 'pageBreak', group: 'inserting', say: { 'ar-SA': ['فاصل صفحة'], 'en-US': ['page break', 'insert page break'] } },
  { action: 'variable', group: 'inserting', takesName: true, say: { 'ar-SA': ['أدرج متغير', 'إدراج متغير', 'أضف متغير'], 'en-US': ['insert variable', 'insert placeholder'] } },
  {
    action: 'readClause', group: 'reading', takesName: true, nameOptional: true, first: true,
    say: { 'ar-SA': ['اقرأ البند', 'اقرأ المادة'], 'en-US': ['read clause', 'read article', 'read section'] },
    example: { 'ar-SA': 'اقرأ البند الثالث', 'en-US': 'read clause 3' },
  },
  { action: 'readComments', group: 'reading', say: { 'ar-SA': ['اقرأ التعليقات'], 'en-US': ['read comments', 'read the comments'] } },
  { action: 'readComment', group: 'reading', say: { 'ar-SA': ['اقرأ التعليق'], 'en-US': ['read comment', 'read this comment', 'read the comment'] } },
  { action: 'readPage', group: 'reading', say: { 'ar-SA': ['اقرأ الصفحة', 'اقرأ هذه الصفحة'], 'en-US': ['read this page', 'read page', 'read the page'] } },
  { action: 'readSelection', group: 'reading', say: { 'ar-SA': ['اقرأ التحديد', 'اقرأ المحدد'], 'en-US': ['read selection', 'read the selection'] } },
  { action: 'stopReading', group: 'reading', say: { 'ar-SA': ['توقف عن القراءة', 'أوقف القراءة'], 'en-US': ['stop reading'] } },
  {
    action: 'goToPage', group: 'navigating', takesName: true, first: true,
    say: { 'ar-SA': ['اذهب للصفحة', 'اذهب إلى الصفحة', 'انتقل للصفحة', 'انتقل إلى الصفحة'], 'en-US': ['go to page', 'jump to page'] },
    example: { 'ar-SA': 'اذهب للصفحة ٥', 'en-US': 'go to page 5' },
  },
  { action: 'nextClause', group: 'navigating', say: { 'ar-SA': ['البند التالي', 'المادة التالية'], 'en-US': ['next clause', 'next article'] } },
  { action: 'prevClause', group: 'navigating', say: { 'ar-SA': ['البند السابق', 'المادة السابقة', 'السابق'], 'en-US': ['previous clause', 'previous article'] } },
  { action: 'docStart', group: 'navigating', say: { 'ar-SA': ['أول المستند', 'بداية المستند', 'أعلى المستند'], 'en-US': ['start of document', 'top of document', 'go to top'] } },
  { action: 'docEnd', group: 'navigating', say: { 'ar-SA': ['آخر المستند', 'نهاية المستند'], 'en-US': ['end of document', 'bottom of document', 'go to end'] } },
  { action: 'nextTable', group: 'navigating', say: { 'ar-SA': ['الجدول التالي'], 'en-US': ['next table'] } },
  {
    action: 'fill', group: 'variables', takesName: true, first: true,
    say: { 'ar-SA': ['املأ', 'عبئ'], 'en-US': ['fill'] },
    example: { 'ar-SA': 'اسم الطرف الأول أحمد محمد', 'en-US': 'first party name Ahmed Mohammed' },
  },
  {
    action: 'addComment', group: 'comments', takesName: true, first: true,
    say: { 'ar-SA': ['أضف تعليق', 'أضف تعليقا', 'إضافة تعليق'], 'en-US': ['add comment', 'add a comment'] },
    example: { 'ar-SA': 'أضف تعليق راجع المبلغ', 'en-US': 'add comment check the amount' },
  },
  { action: 'acceptChange', group: 'review', say: { 'ar-SA': ['اقبل التعديل', 'قبول التعديل'], 'en-US': ['accept change', 'accept this change', 'accept the change'] } },
  { action: 'rejectChange', group: 'review', say: { 'ar-SA': ['ارفض التعديل', 'رفض التعديل'], 'en-US': ['reject change', 'reject this change', 'reject the change'] } },
  { action: 'nextChange', group: 'review', say: { 'ar-SA': ['التعديل التالي'], 'en-US': ['next change'] } },
  { action: 'acceptAll', group: 'review', say: { 'ar-SA': ['اقبل كل التعديلات', 'اقبل جميع التعديلات', 'قبول كل التعديلات'], 'en-US': ['accept all changes'] } },
  { action: 'rejectAll', group: 'review', say: { 'ar-SA': ['ارفض كل التعديلات', 'ارفض جميع التعديلات'], 'en-US': ['reject all changes'] } },
  {
    action: 'find', group: 'findReplace', takesName: true, first: true,
    say: { 'ar-SA': ['ابحث عن', 'ابحث'], 'en-US': ['find', 'search for'] },
    example: { 'ar-SA': 'ابحث عن الشركة', 'en-US': 'find the company' },
  },
  {
    action: 'replace', group: 'findReplace', takesName: true, first: true,
    say: { 'ar-SA': ['استبدل'], 'en-US': ['replace'] },
    example: { 'ar-SA': 'استبدل الشركة بالمؤسسة', 'en-US': 'replace company with firm' },
  },
];

interface Trigger {
  grammar: Grammar;
  key: string;
}

const triggers = (lang: DictationLang): Trigger[] =>
  GRAMMAR.flatMap((g) => g.say[lang].map((w) => ({ grammar: g, key: foldSpoken(stripMarks(w)) })))
    // Commands that take a name come first, so a name that sounds like a command stays a name; then longest first.
    .sort((a, b) => Number(!!b.grammar.takesName) - Number(!!a.grammar.takesName) || b.key.length - a.key.length);

const TRIGGERS: Record<DictationLang, Trigger[]> = { 'ar-SA': triggers('ar-SA'), 'en-US': triggers('en-US') };

/** The speech service sometimes ends a phrase with a mark; it is not part of what was said. */
const TRAILING = /[\s.,!?،؟؛]+$/u;

/**
 * The command a phrase ends with, and the words before it. A one-word command («تراجع», "undo")
 * counts only as the whole phrase, since the same word ends ordinary sentences.
 */
export function parseVoiceCommand(phrase: string, lang: DictationLang): HeardCommand | null {
  const said = stripMarks(phrase).trim().replace(TRAILING, '');
  const key = foldSpoken(said);
  for (const t of TRIGGERS[lang]) {
    const g = t.grammar;
    const hit = g.takesName ? named(said, key, t) ?? (g.nameOptional ? ending(said, key, t) : null) : ending(said, key, t);
    if (hit && !(g.first && hit.before)) return hit;
  }
  return null;
}

function ending(said: string, key: string, t: Trigger): HeardCommand | null {
  const trimmed = key.trim();
  const command = { action: t.grammar.action };
  if (trimmed === t.key) return { before: '', command };
  if (!t.key.includes(' ') || !key.endsWith(' ' + t.key)) return null;
  return { before: said.slice(0, key.length - t.key.length).trim(), command };
}

function named(said: string, key: string, t: Trigger): HeardCommand | null {
  const m = new RegExp(`(^|\\s)${escapeRegExp(t.key)}\\s+(?=\\S)`, 'u').exec(key);
  if (!m) return null;
  const name = said.slice(m.index + m[0].length).trim();
  return { before: said.slice(0, m.index).trim(), command: { action: t.grammar.action, name } };
}

/** What the help lists for a language: each command with the first way to say it. */
export function voiceCommandHelp(lang: DictationLang): { action: VoiceAction; say: string }[] {
  return GRAMMAR.map((g) => ({ action: g.action, say: g.example?.[lang] ?? g.say[lang][0] }));
}

/** The answers a question asked by voice («استبدل…؟») takes; listed in the help, not commands of their own. */
export const VOICE_ANSWERS: Record<DictationLang, { yes: string[]; no: string[] }> = {
  'ar-SA': { yes: ['نعم', 'أجل', 'موافق', 'تمام'], no: ['لا', 'إلغاء', 'ألغ'] },
  'en-US': { yes: ['yes', 'yeah', 'yep', 'confirm', 'ok', 'okay'], no: ['no', 'nope', 'cancel'] },
};

/** "yes", "no", or null when the phrase is neither. */
export function voiceAnswer(phrase: string, lang: DictationLang): 'yes' | 'no' | null {
  const key = foldSpoken(stripMarks(phrase).trim().replace(TRAILING, ''));
  const is = (list: string[]) => list.some((w) => foldSpoken(stripMarks(w)) === key);
  if (is(VOICE_ANSWERS[lang].yes)) return 'yes';
  if (is(VOICE_ANSWERS[lang].no)) return 'no';
  return null;
}

export type VoiceHelpAction = VoiceAction | 'yes' | 'no';

export interface VoiceHelpGroup {
  group: VoiceGroup;
  commands: { action: VoiceHelpAction; say: string; also: string[] }[];
}

/**
 * Every voice command of a language, grouped as the help shows them: the phrase to show (an
 * example for commands that take a name) and the other ways to say it. Plain data, so any panel
 * (the dictation help, a shortcuts list) can show it.
 */
export function voiceCommandGroups(lang: DictationLang): VoiceHelpGroup[] {
  return VOICE_GROUPS.map((group) => {
    const commands: VoiceHelpGroup['commands'] = GRAMMAR.filter((g) => g.group === group).map((g) => ({
      action: g.action,
      say: g.example?.[lang] ?? g.say[lang][0],
      also: g.example ? g.say[lang] : g.say[lang].slice(1),
    }));
    if (group === 'findReplace') {
      const a = VOICE_ANSWERS[lang];
      commands.push({ action: 'yes', say: a.yes[0], also: a.yes.slice(1) }, { action: 'no', say: a.no[0], also: a.no.slice(1) });
    }
    return { group, commands };
  });
}

/** A placeholder the document can take: its key and what the user calls it. */
export interface PlaceholderChoice {
  key: string;
  label: string;
}

const PLACEHOLDER_KEY = /^[a-zA-Z0-9_.-]+$/;
const words = (s: string) => foldSpoken(stripMarks(s)).replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The placeholder key for a spoken name: a known placeholder whose label or key sounds the same
 * («رقم العقد», "contract number"), otherwise English words joined with underscores; null when
 * neither fits (an Arabic name the editor does not know).
 */
export function placeholderKeyFor(spoken: string, known: PlaceholderChoice[]): string | null {
  const said = words(spoken);
  if (!said) return null;
  const match = known.find((k) => words(k.label) === said || words(k.key) === said);
  if (match) return match.key;
  const key = said.replace(/\s+/g, '_');
  return PLACEHOLDER_KEY.test(key) ? key : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const indic = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x0660 + +d));

/**
 * Today in the Umm al-Qura calendar used in Saudi Arabia, as dd/MM/yyyy هـ, with Arabic-Indic digits
 * in a right-to-left paragraph like the Gregorian date.
 */
export function hijriText(rtl: boolean, now = new Date()): string {
  const parts = dateFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const text = `${pad(part('day'))}/${pad(part('month'))}/${part('year')} هـ`;
  return rtl ? indic(text) : text;
}
