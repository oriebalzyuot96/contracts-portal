/**
 * Turns what the speech service heard into what goes in the document, as Word's Dictate does:
 * spoken punctuation becomes marks, "new line" and "new paragraph" become breaks, and each
 * phrase gets a space before it and, in English, a capital where a sentence starts.
 */
export type DictationLang = 'ar-SA' | 'en-US';

/** What the person picked: one language, or both with spoken switching between them. */
export type DictationChoice = DictationLang | 'mixed';

export type DictationPiece = { text: string } | { command: 'line' | 'paragraph' } | { command: 'switch'; to: DictationLang };

/**
 * In mixed dictation, saying the other language's name switches to it. The browser hears one
 * language at a time, so each list includes how that recogniser tends to spell the word.
 */
const SWITCH_WORDS: Record<DictationLang, string[]> = {
  'ar-SA': ['بالإنجليزي', 'بالانجليزي', 'إنجليزي', 'انجليزي', 'انجلش', 'إنجلش', 'انقليزي', 'English'],
  'en-US': ['in Arabic', 'Arabic', 'Arabi', 'عربي', 'بالعربي'],
};

interface Spoken {
  words: string[];
  /** A mark, or a break command. */
  out: string | 'line' | 'paragraph';
}

/** Longer phrases first, so "new paragraph" wins over "new line" style overlaps. */
const SPOKEN: Record<DictationLang, Spoken[]> = {
  'en-US': [
    { words: ['new paragraph'], out: 'paragraph' },
    { words: ['new line'], out: 'line' },
    { words: ['full stop', 'period'], out: '.' },
    { words: ['question mark'], out: '?' },
    { words: ['exclamation mark', 'exclamation point'], out: '!' },
    { words: ['comma'], out: ',' },
    { words: ['colon'], out: ':' },
    { words: ['semicolon'], out: ';' },
    { words: ['open bracket', 'open parenthesis'], out: '(' },
    { words: ['close bracket', 'close parenthesis'], out: ')' },
    { words: ['dash', 'hyphen'], out: '-' },
  ],
  'ar-SA': [
    { words: ['فقرة جديدة'], out: 'paragraph' },
    { words: ['سطر جديد'], out: 'line' },
    { words: ['علامة استفهام'], out: '؟' },
    { words: ['علامة تعجب'], out: '!' },
    { words: ['فاصلة منقوطة'], out: '؛' },
    { words: ['فاصلة', 'فاصله'], out: '،' },
    { words: ['نقطتين', 'نقطتان'], out: ':' },
    { words: ['نقطة', 'نقطه'], out: '.' },
    { words: ['فتح قوس'], out: '(' },
    { words: ['إغلاق قوس', 'اغلاق قوس'], out: ')' },
    { words: ['شرطة'], out: '-' },
  ],
};

/** Marks that attach to the word before them; no space goes in front. */
const CLOSING = /^[.,;:!?)\]،؛؟]/;
/** After these the next English word starts a sentence. */
const SENTENCE_END = /[.!?؟]\s*$/;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits a heard phrase into text and break commands, with spoken punctuation replaced. */
export function spokenPieces(phrase: string, lang: DictationLang, mixed = false): DictationPiece[] {
  if (mixed) {
    const words = [...SWITCH_WORDS[lang]].sort((a, b) => b.length - a.length).map(escape);
    const m = new RegExp(`(^|\\s)(${words.join('|')})(?=\\s|$)`, 'iu').exec(phrase);
    if (m) {
      const to: DictationLang = lang === 'ar-SA' ? 'en-US' : 'ar-SA';
      const before = spokenPieces(phrase.slice(0, m.index), lang);
      const after = phrase.slice(m.index + m[0].length).trim();
      // Words after the switch word were still heard by this language's recogniser.
      return [...before, ...(after ? spokenPieces(after, lang) : []), { command: 'switch', to }];
    }
  }
  const list = SPOKEN[lang];
  const alternatives = list.flatMap((s) => s.words).sort((a, b) => b.length - a.length).map(escape);
  // Whole words only: \b does not work for Arabic, so spaces or the ends of the phrase bound them.
  const re = new RegExp(`(^|\\s)(${alternatives.join('|')})(?=\\s|$)`, 'giu');
  const pieces: DictationPiece[] = [];
  let text = '';
  let last = 0;
  for (const m of phrase.matchAll(re)) {
    text += phrase.slice(last, m.index) + m[1];
    last = m.index! + m[0].length;
    const spoken = list.find((s) => s.words.some((w) => w.toLocaleLowerCase() === m[2].toLocaleLowerCase()))!;
    if (spoken.out === 'line' || spoken.out === 'paragraph') {
      if (text.trim()) pieces.push({ text: tidy(text) });
      text = '';
      pieces.push({ command: spoken.out });
    } else text = text.replace(/\s+$/, '') + spoken.out + ' ';
  }
  text += phrase.slice(last);
  if (text.trim()) pieces.push({ text: tidy(text) });
  return pieces;
}

/** Spoken punctuation and breaks for the help, each with the first way to say it. */
export function spokenMarks(lang: DictationLang): { say: string; out: Spoken['out'] }[] {
  return SPOKEN[lang].map((s) => ({ say: s.words[0], out: s.out }));
}

const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([.,;:!?)\]،؛؟])/g, '$1').trim();

/**
 * The text to insert after `before` (the text up to the caret in its paragraph): a space unless
 * the caret already follows one, starts the paragraph, or the text opens with a closing mark;
 * an English capital at the start of a paragraph or a sentence.
 */
export function joinPhrase(before: string, text: string, lang: DictationLang): string {
  if (!text) return '';
  let out = text;
  if (lang === 'en-US' && (!before.trim() || SENTENCE_END.test(before))) out = out.charAt(0).toLocaleUpperCase('en-US') + out.slice(1);
  const needsSpace = before.length > 0 && !/\s$/.test(before) && !/[(\[]$/.test(before) && !CLOSING.test(out);
  return needsSpace ? ' ' + out : out;
}
