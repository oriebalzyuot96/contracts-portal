/** Unicode blocks the Special character dialog browses, each as code point ranges. */
export enum CharBlock {
  Recent = 'recent',
  Favourites = 'favourites',
  All = 'all',
  Punctuation = 'punctuation',
  Currency = 'currency',
  Latin = 'latin',
  Arabic = 'arabic',
  Math = 'math',
  Arrows = 'arrows',
  Letterlike = 'letterlike',
  Shapes = 'shapes',
  Greek = 'greek',
  Marks = 'marks',
  Emoji = 'emoji',
}

/** Blocks that hold characters, in the order the dialog lists them. */
export const CHAR_RANGES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  [CharBlock.Punctuation]: [[0xa1, 0xbf], [0x2010, 0x2027], [0x2030, 0x205e], [0x2e00, 0x2e1f]],
  [CharBlock.Currency]: [[0x24, 0x24], [0xa2, 0xa5], [0x20a0, 0x20c0], [0xfdfc, 0xfdfc]],
  [CharBlock.Latin]: [[0xc0, 0xff], [0x100, 0x17f]],
  [CharBlock.Arabic]: [[0x60c, 0x60c], [0x61b, 0x61f], [0x621, 0x63a], [0x640, 0x652], [0x660, 0x66d], [0x6a9, 0x6a9], [0x6af, 0x6af], [0x6cc, 0x6cc], [0x6f0, 0x6f9], [0xfd3e, 0xfd3f]],
  [CharBlock.Math]: [[0xb1, 0xb1], [0xd7, 0xd7], [0xf7, 0xf7], [0x2200, 0x22ff]],
  [CharBlock.Arrows]: [[0x2190, 0x21ff]],
  [CharBlock.Letterlike]: [[0x2100, 0x214f], [0x2150, 0x218f]],
  [CharBlock.Shapes]: [[0x25a0, 0x25ff], [0x2600, 0x26ff], [0x2700, 0x27bf]],
  [CharBlock.Greek]: [[0x391, 0x3a9], [0x3b1, 0x3c9]],
  [CharBlock.Emoji]: [
    [0x2300, 0x23ff],
    [0x2600, 0x26ff],
    [0x2700, 0x27bf],
    [0x2b00, 0x2bff],
    [0x1f000, 0x1faff],
  ],
};

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

/** Whether a single-scalar or flag pair is a pickable emoji (not a lone modifier or tag). */
export function isPickerEmoji(char: string): boolean {
  const cps = [...char];
  if (cps.length === 2) {
    const a = cps[0].codePointAt(0)!;
    const b = cps[1].codePointAt(0)!;
    return a >= 0x1f1e6 && a <= 0x1f1ff && b >= 0x1f1e6 && b <= 0x1f1ff;
  }
  if (cps.length !== 1 || !PICTOGRAPHIC.test(char)) return false;
  const cp = cps[0].codePointAt(0)!;
  if (cp >= 0x1f3fb && cp <= 0x1f3ff) return false;
  if (cp >= 0xe0020 && cp <= 0xe007f) return false;
  if (cp === 0xfe0f || cp === 0x200d) return false;
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return false;
  return true;
}

/** Regional-indicator pairs that name a real region, so the picker offers no letter pairs that draw as no flag. */
export function flagEmojiChars(): string[] {
  const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const out: string[] = [];
  for (let a = 0; a < 26; a++) {
    for (let b = 0; b < 26; b++) {
      const code = String.fromCharCode(65 + a, 65 + b);
      if (regions.of(code)) out.push(String.fromCodePoint(0x1f1e6 + a, 0x1f1e6 + b));
    }
  }
  return out;
}

/** One formatting mark: a character with no ink of its own that contracts in two scripts rely on. */
export interface FormatMark {
  char: string;
  /** Translation key of its name. */
  key: string;
  /** What formatting marks draw in its place. */
  glyph: string;
}

/** Characters of the Formatting marks menu: spaces, hyphen, direction marks and joiners. */
export const FORMAT_MARKS: readonly FormatMark[] = [
  { char: ' ', key: 'WORD_EDITOR_MARK_NBSP', glyph: '°' },
  { char: ' ', key: 'WORD_EDITOR_MARK_NNBSP', glyph: '°' },
  { char: '‑', key: 'WORD_EDITOR_MARK_NB_HYPHEN', glyph: '‑' },
  { char: '‎', key: 'WORD_EDITOR_MARK_LRM', glyph: 'LRM' },
  { char: '‏', key: 'WORD_EDITOR_MARK_RLM', glyph: 'RLM' },
  { char: '​', key: 'WORD_EDITOR_MARK_ZWSP', glyph: 'ZWSP' },
  { char: '‌', key: 'WORD_EDITOR_MARK_ZWNJ', glyph: 'ZWNJ' },
  { char: '‍', key: 'WORD_EDITOR_MARK_ZWJ', glyph: 'ZWJ' },
  { char: '⁠', key: 'WORD_EDITOR_MARK_WJ', glyph: 'WJ' },
];

/** Characters drawn as a mark with formatting marks on; the others are ordinary text. */
export const MARK_GLYPHS: ReadonlyMap<string, string> = new Map(FORMAT_MARKS.map(m => [m.char, m.glyph]));

/** Matches any formatting mark character. */
export const MARK_PATTERN = new RegExp(`[${FORMAT_MARKS.map(m => m.char).join('')}]`, 'u');

/** Names of common characters, English first and Arabic after, for the search box. */
const NAMES: Readonly<Record<number, string>> = {
  0xa7: 'section sign paragraph قسم مادة',
  0xb6: 'pilcrow paragraph فقرة',
  0xa9: 'copyright حقوق النشر',
  0xae: 'registered مسجلة',
  0x2122: 'trademark علامة تجارية',
  0xb0: 'degree درجة',
  0xb1: 'plus minus زائد ناقص',
  0xd7: 'multiplication times ضرب',
  0xf7: 'division قسمة',
  0x2014: 'em dash شرطة طويلة',
  0x2013: 'en dash شرطة',
  0x2026: 'ellipsis حذف',
  0x2022: 'bullet نقطة',
  0x20ac: 'euro يورو',
  0x24: 'dollar دولار',
  0xa3: 'pound sterling جنيه',
  0xa5: 'yen ين',
  0xfdfc: 'saudi riyal rial ريال',
  0x20bd: 'ruble روبل',
  0x20b9: 'rupee روبية',
  0x2192: 'arrow right سهم يمين',
  0x2190: 'arrow left سهم يسار',
  0x2191: 'arrow up سهم أعلى',
  0x2193: 'arrow down سهم أسفل',
  0x2194: 'arrow left right سهم',
  0x2260: 'not equal لا يساوي',
  0x2264: 'less than or equal أقل من أو يساوي',
  0x2265: 'greater than or equal أكبر من أو يساوي',
  0x221e: 'infinity لانهاية',
  0x2211: 'sum summation مجموع',
  0x221a: 'square root جذر',
  0x2248: 'approximately equal تقريبا',
  0x2030: 'per mille لكل ألف',
  0x2713: 'check mark صح',
  0x2714: 'heavy check mark صح',
  0x2717: 'ballot x خطأ',
  0x2610: 'ballot box مربع',
  0x2611: 'ballot box check مربع صح',
  0x2612: 'ballot box x مربع خطأ',
  0x2605: 'black star نجمة',
  0x25cf: 'black circle دائرة',
  0x25a0: 'black square مربع',
  0xab: 'left guillemet علامة اقتباس',
  0xbb: 'right guillemet علامة اقتباس',
  0xbd: 'one half نصف',
  0xbc: 'one quarter ربع',
  0xbe: 'three quarters ثلاثة أرباع',
  0x60c: 'arabic comma فاصلة',
  0x61b: 'arabic semicolon فاصلة منقوطة',
  0x61f: 'arabic question mark علامة استفهام',
  0x640: 'tatweel kashida تطويل',
  0x66a: 'arabic percent نسبة مئوية',
  0x66b: 'arabic decimal separator فاصل عشري',
  0x66c: 'arabic thousands separator فاصل الآلاف',
  0xfd3e: 'ornate left parenthesis قوس مزخرف',
  0xfd3f: 'ornate right parenthesis قوس مزخرف',
  0x3a9: 'omega أوميغا',
  0x3c0: 'pi باي',
  0x3b1: 'alpha ألفا',
  0x3b2: 'beta بيتا',
  0x1f600: 'grinning face smile happy وجه مبتسم',
  0x1f603: 'smiling face happy سعيد',
  0x1f642: 'slightly smiling face ابتسامة',
  0x1f609: 'winking face غمزة',
  0x1f60a: 'smiling face blush ابتسامة خجل',
  0x1f60d: 'heart eyes love حب',
  0x1f622: 'crying face sad حزين',
  0x1f621: 'angry face غاضب',
  0x1f914: 'thinking face تفكير',
  0x1f44d: 'thumbs up like approve موافق إعجاب',
  0x1f44e: 'thumbs down dislike رفض',
  0x1f44f: 'clapping hands applause تصفيق',
  0x1f64f: 'folded hands thanks please شكر',
  0x1f91d: 'handshake agreement deal اتفاق مصافحة',
  0x1f4c4: 'page document ورقة مستند',
  0x1f4dd: 'memo note write مذكرة كتابة',
  0x1f4c5: 'calendar date تقويم تاريخ',
  0x1f4b0: 'money bag مال',
  0x1f4b5: 'dollar banknote ورقة نقدية',
  0x1f512: 'locked lock مقفل',
  0x1f511: 'key مفتاح',
  0x1f50d: 'magnifying glass search بحث',
  0x1f4de: 'telephone phone هاتف',
  0x1f4e7: 'email mail بريد',
  0x1f3e0: 'house home بيت منزل',
  0x1f3e2: 'office building مبنى مكتب',
  0x1f680: 'rocket launch صاروخ',
  0x1f525: 'fire hot نار',
  0x1f389: 'party popper celebration احتفال',
};

export interface SpecialChar {
  char: string;
  code: number;
  /** Search words: name, hex code. */
  words: string;
}

const hex = (code: number) => code.toString(16).toUpperCase().padStart(4, '0');

export const codeLabel = (char: string) => `U+${hex(char.codePointAt(0) ?? 0)}`;

export function charEntry(code: number): SpecialChar {
  return {
    char: String.fromCodePoint(code),
    code,
    words: `${NAMES[code] ?? ''} u+${hex(code)} ${hex(code)}`.toLowerCase(),
  };
}

/** Characters of a block in code point order; blocks that hold no ranges give an empty list. */
export function blockChars(block: string): SpecialChar[] {
  const ranges = CHAR_RANGES[block] ?? [];
  const out: SpecialChar[] = [];
  const emoji = block === CharBlock.Emoji;
  for (const [from, to] of ranges) {
    for (let c = from; c <= to; c++) {
      const char = String.fromCodePoint(c);
      if (emoji && !isPickerEmoji(char)) continue;
      out.push(charEntry(c));
    }
  }
  if (emoji) {
    const seen = new Set(out.map(c => c.char));
    for (const char of flagEmojiChars()) {
      if (seen.has(char)) continue;
      seen.add(char);
      const code = char.codePointAt(0) ?? 0;
      out.push({
        char,
        code,
        words: `${NAMES[code] ?? 'flag'} flag u+${hex(code)} ${hex(code)}`.toLowerCase(),
      });
    }
  }
  return out;
}

/** Every character of every block, once. */
export function allChars(): SpecialChar[] {
  const seen = new Set<number>();
  const out: SpecialChar[] = [];
  for (const block of Object.keys(CHAR_RANGES))
    for (const c of blockChars(block)) if (!seen.has(c.code)) (seen.add(c.code), out.push(c));
  return out;
}

/** The characters of `list` that match the query: its text, or words of the name, or a hex code. */
export function searchChars(list: SpecialChar[], query: string): SpecialChar[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const single = [...q].length === 1 ? q.codePointAt(0) : null;
  const terms = q.replace(/^u\+/, '').split(/\s+/);
  return list.filter(c => c.code === single || terms.every(t => c.words.includes(t)));
}

/** The custom characters kept in the dialog: most recent first, capped. */
export const RECENT_LIMIT = 24;

export function pushRecent(list: string[], char: string): string[] {
  return [char, ...list.filter(c => c !== char)].slice(0, RECENT_LIMIT);
}

export function toggleFavourite(list: string[], char: string): string[] {
  return list.includes(char) ? list.filter(c => c !== char) : [...list, char];
}

export const isCharList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(c => typeof c === 'string');
