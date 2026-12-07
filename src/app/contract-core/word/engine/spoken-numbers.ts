import type { DictationLang } from './dictation-text';
import { foldSpoken, stripMarks } from './spoken-fold';
import { NumberWordKind } from './spoken-numbers.enum';

/**
 * Spoken numbers as digits: «مئة وخمسين ألف» becomes 150,000 and "one hundred fifty thousand"
 * becomes 150,000. Only runs of number words change; other words stay as heard. A number under
 * ten stays a word ("one of the parties", «أحد الطرفين»), as contract style spells those out.
 */
interface NumberWord {
  kind: NumberWordKind;
  value: number;
  /** «ألفين»: two thousand in one word. */
  times?: number;
}

const entries = (kind: NumberWordKind, list: [string[], number][], times?: number) =>
  list.flatMap(([words, value]) =>
    words.map(w => [foldSpoken(w), { kind, value, times }] as const)
  );

const AR_UNIT_STEMS: [string, number][] = [
  ['ثلاث', 3],
  ['أربع', 4],
  ['خمس', 5],
  ['ست', 6],
  ['سبع', 7],
  ['ثمان', 8],
  ['تسع', 9],
];

const AR_WORDS = new Map<string, NumberWord>([
  ...entries(NumberWordKind.Unit, [
    [['واحد', 'واحدة', 'أحد', 'إحدى'], 1],
    [['اثنان', 'اثنين', 'اثنتان', 'اثنتين', 'اثنا', 'اثني', 'اثنتا'], 2],
    [['ثلاث', 'ثلاثة'], 3],
    [['أربع', 'أربعة'], 4],
    [['خمس', 'خمسة'], 5],
    [['ست', 'ستة'], 6],
    [['سبع', 'سبعة'], 7],
    [['ثمان', 'ثماني', 'ثمانية'], 8],
    [['تسع', 'تسعة'], 9],
  ]),
  ...entries(NumberWordKind.TenTail, [[['عشر', 'عشرة'], 10]]),
  ...entries(NumberWordKind.Ten, [
    [['عشرون', 'عشرين'], 20],
    [['ثلاثون', 'ثلاثين'], 30],
    [['أربعون', 'أربعين'], 40],
    [['خمسون', 'خمسين'], 50],
    [['ستون', 'ستين'], 60],
    [['سبعون', 'سبعين'], 70],
    [['ثمانون', 'ثمانين'], 80],
    [['تسعون', 'تسعين'], 90],
  ]),
  ...entries(NumberWordKind.Hundred, [[['مئة', 'مائة', 'مية', 'ميه'], 100]]),
  ...entries(NumberWordKind.Hundreds, [
    [['مئتان', 'مئتين', 'مائتان', 'مائتين', 'مئتا', 'مائتا', 'ميتين'], 200],
    ...AR_UNIT_STEMS.map(([stem, n]): [string[], number] => [
      [stem + 'مئة', stem + 'مائة', stem + 'مية'],
      n * 100,
    ]),
  ]),
  ...entries(NumberWordKind.Scale, [
    [['ألف', 'ألفا', 'آلاف'], 1000],
    [['مليون', 'مليونا', 'ملايين'], 1e6],
    [['مليار', 'مليارا', 'مليارات'], 1e9],
  ]),
  ...entries(
    NumberWordKind.Scale,
    [
      [['ألفان', 'ألفين'], 1000],
      [['مليونان', 'مليونين'], 1e6],
    ],
    2
  ),
]);

const EN_WORDS = new Map<string, NumberWord>([
  ...entries(
    NumberWordKind.Unit,
    ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].map(
      (w, i): [string[], number] => [[w], i + 1]
    )
  ),
  ...entries(
    NumberWordKind.Teen,
    [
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
    ].map((w, i): [string[], number] => [[w], i + 10])
  ),
  ...entries(
    NumberWordKind.Ten,
    ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'].map(
      (w, i): [string[], number] => [[w], (i + 2) * 10]
    )
  ),
  ...entries(NumberWordKind.Hundred, [[['hundred'], 100]]),
  ...entries(NumberWordKind.Scale, [
    [['thousand'], 1000],
    [['million'], 1e6],
    [['billion'], 1e9],
  ]),
]);

const WORDS: Record<DictationLang, Map<string, NumberWord>> = {
  'ar-SA': AR_WORDS,
  'en-US': EN_WORDS,
};
/** Smallest value written as digits. */
const MIN_DIGITS = 10;

interface Run {
  total: number;
  current: number;
  last: NumberWordKind | null;
  lastScale: number;
}

const fresh = (): Run => ({ total: 0, current: 0, last: null, lastScale: Infinity });
const value = (r: Run) => r.total + r.current;

/**
 * Adds one number word to a run, or returns null when it starts a new number. `joined` is an
 * Arabic «و» or an English "and" in front of the word.
 */
function extend(r: Run, w: NumberWord, joined: boolean, lang: DictationLang): Run | null {
  const first = r.last === null;
  const afterBig =
    r.last === NumberWordKind.Hundred ||
    r.last === NumberWordKind.Hundreds ||
    r.last === NumberWordKind.Scale;
  const en = lang === 'en-US';
  const add = (n: number, last: NumberWordKind): Run => ({ ...r, current: r.current + n, last });
  switch (w.kind) {
    case NumberWordKind.Unit:
      if (
        first ||
        joined ||
        (en && (afterBig || (r.last === NumberWordKind.Ten && r.current % 10 === 0)))
      )
        return add(w.value, NumberWordKind.Unit);
      return null;
    case NumberWordKind.Teen:
    case NumberWordKind.Ten:
    case NumberWordKind.Hundreds:
      return first || joined || (en && afterBig) ? add(w.value, w.kind) : null;
    case NumberWordKind.TenTail:
      if (r.last === NumberWordKind.Unit && !joined && r.current % 10 > 0)
        return add(10, NumberWordKind.Teen);
      return first || joined ? add(10, NumberWordKind.Teen) : null;
    case NumberWordKind.Hundred:
      if (
        (r.last === NumberWordKind.Unit || r.last === NumberWordKind.Teen) &&
        !joined &&
        r.current > 0 &&
        r.current < 100
      )
        return { ...r, current: r.current * 100, last: NumberWordKind.Hundred };
      return first || joined ? add(100, NumberWordKind.Hundred) : null;
    case NumberWordKind.Scale: {
      const scale = w.value * (w.times ?? 1);
      if (w.value >= r.lastScale || (w.times && r.current > 0)) return null;
      return {
        total: r.total + (r.current || 1) * scale,
        current: 0,
        last: NumberWordKind.Scale,
        lastScale: w.value,
      };
    }
  }
}

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

interface Word {
  start: number;
  end: number;
  /** The number word (or hyphenated parts) when this word is one. */
  numbers: NumberWord[] | null;
  /** Text kept in front of the digits: an Arabic «و». */
  prefix: string;
  joined: boolean;
  /** Only spaces separate it from the word before. */
  touching: boolean;
  isAnd: boolean;
}

function lookup(
  core: string,
  lang: DictationLang
): { numbers: NumberWord[]; prefix: string } | null {
  const table = WORDS[lang];
  const key = foldSpoken(stripMarks(core));
  const whole = key.split('-').map(part => table.get(part));
  if (whole.every(Boolean)) return { numbers: whole as NumberWord[], prefix: '' };
  if (lang === 'ar-SA' && key.startsWith('و')) {
    const rest = table.get(key.slice(1));
    if (rest) return { numbers: [rest], prefix: core.charAt(0) };
  }
  return null;
}

function words(text: string, lang: DictationLang): Word[] {
  const out: Word[] = [];
  let lastEnd = -1;
  for (const m of text.matchAll(/\S+/g)) {
    const token = m[0];
    const lead = token.length - token.replace(/^[^\p{L}\p{M}]+/u, '').length;
    const core = token.slice(lead).replace(/[^\p{L}\p{M}]+$/u, '');
    const start = m.index! + lead;
    const end = start + core.length;
    const found = core ? lookup(core, lang) : null;
    const touching = lastEnd >= 0 && lead === 0 && /^\s+$/.test(text.slice(lastEnd, start));
    out.push({
      start,
      end,
      numbers: found?.numbers ?? null,
      prefix: found?.prefix ?? '',
      joined: !!found?.prefix,
      touching,
      isAnd: lang === 'en-US' && foldSpoken(core) === 'and',
    });
    lastEnd = end === m.index! + token.length ? end : -1;
  }
  return out;
}

interface Found {
  start: number;
  end: number;
  prefix: string;
  value: number;
}

/** Spoken number words in `text` written as grouped Western digits. */
export function spokenNumbers(text: string, lang: DictationLang): string {
  const list = words(text, lang);
  const found: Found[] = [];
  let run: Run | null = null;
  let open: Found | null = null;
  const close = () => {
    if (open && run) found.push({ ...open, value: value(run) });
    run = null;
    open = null;
  };
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    const next = list[i + 1];
    if (
      w.isAnd &&
      run &&
      open &&
      next?.numbers &&
      next.touching &&
      w.touching &&
      (run.last === NumberWordKind.Hundred || run.last === NumberWordKind.Scale)
    ) {
      next.joined = true;
      continue;
    }
    if (!w.numbers) {
      close();
      continue;
    }
    if (!w.touching) close();
    for (const n of w.numbers) {
      const grown: Run | null = run ? extend(run, n, w.joined, lang) : null;
      if (grown && open) {
        run = grown;
        open.end = w.end;
        continue;
      }
      close();
      run = extend(fresh(), n, false, lang);
      open = run ? { start: w.start, end: w.end, prefix: w.prefix, value: 0 } : null;
    }
  }
  close();
  let out = text;
  for (const f of found.reverse()) {
    if (f.value < MIN_DIGITS) continue;
    out = out.slice(0, f.start) + f.prefix + group(f.value) + out.slice(f.end);
  }
  return out;
}
