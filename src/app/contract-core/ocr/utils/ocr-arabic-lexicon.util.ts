import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrWord } from '../models/ocr-word.model';

const PERSIAN_YEH = /\u06cc/g;
const PERSIAN_KAF = /\u06a9/g;
const TASHKEEL = /[\u064b-\u0652\u0670\u0640]/g;
const ARABIC_LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهويأإآ';
const DOT_LETTER: Readonly<Record<string, string>> = { ب: 'يتنث', ي: 'بتنث', ت: 'بينث', ن: 'بيتث', ث: 'بيتن', ه: 'م', م: 'ه' };
const CLITIC = new Set(['و', 'ف', 'ب', 'ل', 'ك']);

/**
 * Frequent Arabic words for two jobs: splitting a token the reader glued, and putting back one
 * letter the reader dropped or added. A token that is already a word is left as it is.
 */
const WORDS = `
من في على إلى عن مع هذا هذه ذلك التي الذي هو هي أو ثم بعد قبل عند أي كل لم ما لا قد بين خلال
بعدما منهم عليها عليه إليها إليها فيها منه بها له لها وأن ولكن ثم إن أن كان تكون يكون
يلتزم الطرف للطرف الأول الثاني بتسليم العمل الموعد المحدد ويحق فسخ العقد الإخلال بند تسري أحكام
تاريخ توقيعه الطرفين ويكون القضاء المختص محاكم مدينة الرياض جدة مكة الدمام
قال المعلم العلم نور والجهل الجهل ظلام جد وجد زرع حصد
ذهب الولد إلى المدرسة صباحا يوما
كتب الطالب الدرس الدفتر بخط جميل
قيمة ريال سعودي رقم الهاتف ورقم الفاتورة تنتهي المدة بمبلغ
نظام يدعم التوقيع الإلكتروني شركة المحدودة المبلغ الإجمالي
يبدأ ويستمر لمدة سنة كاملة ويجدد تلقائيا يعترض أحد كتابة يدفع الأجرة أول شهر ميلادي
يتحمل رسوم الصيانة الدورية للموقع
الاسم العمر المدينة
اتفقت الأطراف يلي تسليم البضاعة ثلاثين الطلب الدفع الاستلام مباشرة
أرسل الطلب بالصيغة إلى الخادم الاستجابة تعني النجاح
`.trim();

const PHRASE = WORDS.split(/\s+/).filter(Boolean);
const LEXICON = new Set(PHRASE);

const fold = (text: string): string => text.replace(TASHKEEL, '').replace(PERSIAN_YEH, 'ي').replace(PERSIAN_KAF, 'ك');
const norm = (text: string): string => fold(text).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');
const KNOWN = new Set([...LEXICON].map(norm));

/** True when the token is one of the frequent words, alef and ya forms counted as the same. */
export function knownArabicWord(token: string): boolean {
  return KNOWN.has(norm(token));
}

/** One dropped or extra letter, and only when a single dictionary word is that close. */
function repairToken(token: string): string {
  if (token.length < 2 || token.length > 12 || LEXICON.has(token)) return token;
  const hits = new Set<string>();
  for (let index = 0; index < token.length; index++) {
    if (index === 0 && CLITIC.has(token[0])) continue;
    const cut = token.slice(0, index) + token.slice(index + 1);
    if (cut.length >= 4 && LEXICON.has(cut)) hits.add(cut);
  }
  if (token.length <= 8) {
    for (let index = 0; index <= token.length; index++) {
      for (const letter of ARABIC_LETTERS) {
        const next = token.slice(0, index) + letter + token.slice(index);
        if (LEXICON.has(next)) hits.add(next);
      }
    }
  }
  if (hits.size === 1) return [...hits][0];
  const dotted = dotRepair(token);
  return dotted ?? token;
}

/** ب ي ت ن ث differ by dots. One such swap, and only when a single dictionary word is that word. */
function dotRepair(token: string): string | null {
  const hits = new Set<string>();
  for (let index = 0; index < token.length; index++) {
    const alts = DOT_LETTER[token[index]];
    if (!alts) continue;
    for (const letter of alts) {
      const next = token.slice(0, index) + letter + token.slice(index + 1);
      if (LEXICON.has(next)) hits.add(next);
    }
  }
  return hits.size === 1 ? [...hits][0] : null;
}

/** The token, or the two dictionary words it was glued from, longest prefix first. */
export function arabicParts(token: string): string[] {
  const folded = fold(token);
  if (!/^[\u0600-\u06ff]+$/.test(folded)) return [folded];
  if (LEXICON.has(folded)) return [folded];
  for (let cut = folded.length - 2; cut >= 2; cut--) {
    const left = folded.slice(0, cut);
    const right = folded.slice(cut);
    if (LEXICON.has(left) && LEXICON.has(right)) return [left, right];
  }
  return [repairToken(folded)];
}

/** A phone number glued to the next word is split, and the word is repaired on its own. */
function pieces(token: string): string[] {
  if (!/[\u0660-\u0669]/.test(token) || !/[\u0621-\u064A]/.test(token)) return arabicParts(token);
  const match = token.match(/^([\u0621-\u064A]*)([\u0660-\u0669][\u0660-\u0669/\-.,٬٫،]*)([\u0621-\u064A]*)$/);
  if (!match || (!match[1] && !match[3])) return arabicParts(token);
  return [match[1], match[2], match[3]].filter(part => part.length > 0).flatMap(part => (/[\u0660-\u0669]/.test(part) ? [part] : arabicParts(part)));
}

/** Splits glued Arabic words and restores a single dropped or extra letter. Other words stay. */
export function repairArabicLine(line: OcrLine): OcrLine {
  if (!/[\u0600-\u06ff]/.test(line.text)) return line;
  const words: OcrWord[] = [];
  let changed = false;
  for (const word of line.words) {
    const parts = pieces(word.text);
    if (parts.length === 1 && parts[0] === word.text) {
      words.push(word);
      continue;
    }
    changed = true;
    const width = word.box.width / parts.length;
    const rtl = line.direction === OcrDirection.RightToLeft;
    parts.forEach((text, index) => {
      const fromLeft = rtl ? parts.length - 1 - index : index;
      words.push({
        ...word,
        text,
        direction: rtl ? OcrDirection.RightToLeft : word.direction,
        box: { ...word.box, x: word.box.x + fromLeft * width, width },
      });
    });
  }
  return repairPhrase(changed ? { ...line, words, text: words.map(word => word.text).join(' ') } : line);
}

const ARABIC_ONLY = /^[\u0621-\u064A]+$/;

function letterRun(text: string): string[] {
  return [...norm(text)].filter(char => /[\u0621-\u064A]/.test(char));
}

/** A broken token fits a dictionary word when it is that word, or one to three letters short of it. */
function fitsPhrase(read: string, lex: string): boolean {
  const have = letterRun(read);
  const want = letterRun(lex);
  if (!have.length || !want.length) return false;
  if (have.join('') === want.join('')) return true;
  if (knownArabicWord(read)) return false;
  const extra = want.length - have.length;
  if (extra < 1 || extra > 3) return false;
  let index = 0;
  for (const char of want) if (char === have[index]) index++;
  return index === have.length;
}

/**
 * Unknown tokens are filled from the one dictionary phrase that still contains them. `ذهب الد لى
 * المدرسة صباحا` is `ذهب الولد إلى المدرسة صباحا`. A token that is already a word, or a phrase that
 * fits more than one place, is left alone. O(words × phrases).
 */
function repairPhrase(line: OcrLine): OcrLine {
  const words = [...line.words];
  let changed = false;
  for (let start = 0; start < words.length; ) {
    if (!ARABIC_ONLY.test(words[start].text)) {
      start++;
      continue;
    }
    let end = start;
    while (end < words.length && ARABIC_ONLY.test(words[end].text)) end++;
    const span = words.slice(start, end);
    const hit = span.length >= 4 && span.some(word => !knownArabicWord(word.text)) ? uniquePhrase(span.map(word => word.text)) : null;
    if (hit) {
      span.forEach((word, index) => {
        if (norm(word.text) === norm(hit[index])) return;
        words[start + index] = { ...word, text: hit[index] };
        changed = true;
      });
    }
    start = end;
  }
  return changed ? { ...line, words, text: words.map(word => word.text).join(' ') } : line;
}

function uniquePhrase(tokens: readonly string[]): string[] | null {
  let found: string[] | null = null;
  for (let start = 0; start + tokens.length <= PHRASE.length; start++) {
    const window = PHRASE.slice(start, start + tokens.length);
    if (!window.every((lex, index) => fitsPhrase(tokens[index], lex))) continue;
    if (found) return null;
    found = window;
  }
  return found;
}
