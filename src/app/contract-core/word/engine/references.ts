/**
 * Word's References tab built on complex fields (17.16): captions numbered by SEQ fields, a table of
 * figures (a TOC field with \c), index entries (XE fields) and the index (an INDEX field). These are
 * pure builders and readers; the editor places what they build and records the undo step.
 */
import { toArabicDigits } from './date-formats';
import { strongDirection } from './direction';
import { Inline, newParagraph, Paragraph, cachedParagraphText } from './model';
import { make, W_NS, withProp, XML_NS } from './xml';
import { CaptionNumbering, CaptionPosition } from './references.enum';

export { CaptionNumbering, CaptionPosition };

// ---- fields inside a paragraph ----

/** One complex field of a paragraph by inline index; `sep` is -1 for a field without a result (XE). */
export interface FieldSpan {
  begin: number;
  sep: number;
  end: number;
  code: string;
}

const fieldChar = (inl: Inline | undefined): string | null => {
  if (inl?.kind !== 'hidden') return null;
  const el = inl.el;
  const found =
    el.localName === 'fldChar'
      ? el
      : el.firstElementChild
        ? el.getElementsByTagNameNS(W_NS, 'fldChar')[0]
        : undefined;
  return found?.getAttributeNS(W_NS, 'fldCharType') ?? null;
};

const instrOf = (inl: Inline): string => {
  if (inl.kind !== 'hidden') return '';
  const el =
    inl.el.localName === 'instrText'
      ? inl.el
      : inl.el.firstElementChild
        ? inl.el.getElementsByTagNameNS(W_NS, 'instrText')[0]
        : undefined;
  return el?.textContent ?? '';
};

const spanMemo = new WeakMap<Paragraph, { rev: number; inlines: Inline[]; length: number; spans: FieldSpan[] }>();

/**
 * Every field that begins and ends in the paragraph, nested ones included, in order of their begin.
 * Remembered while the revision and the inline list stay the same; callers only read the spans.
 */
export function fieldSpans(p: Paragraph): FieldSpan[] {
  const memo = spanMemo.get(p);
  if (memo && memo.rev === p.rev && memo.inlines === p.inlines && memo.length === p.inlines.length) return memo.spans;
  const spans = scanFieldSpans(p);
  spanMemo.set(p, { rev: p.rev, inlines: p.inlines, length: p.inlines.length, spans });
  return spans;
}

function scanFieldSpans(p: Paragraph): FieldSpan[] {
  const out: FieldSpan[] = [];
  if (!p.inlines.some(inl => inl.kind === 'hidden')) return out;
  const open: FieldSpan[] = [];
  p.inlines.forEach((inl, i) => {
    const type = fieldChar(inl);
    if (type === 'begin') {
      const f = { begin: i, sep: -1, end: -1, code: '' };
      open.push(f);
      out.push(f);
    } else if (type === 'separate' && open.length) open[open.length - 1].sep = i;
    else if (type === 'end' && open.length) open.pop()!.end = i;
    else if (open.length && open[open.length - 1].sep < 0)
      open[open.length - 1].code += instrOf(inl);
  });
  return out.filter(f => f.end >= 0);
}

/** The name of a field code: its first word in capitals. */
export const fieldName = (code: string) => code.trim().split(/\s+/)[0]?.toUpperCase() ?? '';

/** The visible result of a field, as text. */
export function fieldResult(p: Paragraph, f: FieldSpan): string {
  if (f.sep < 0) return '';
  return p.inlines
    .slice(f.sep + 1, f.end)
    .map(x => (x.kind === 'text' ? x.text : ''))
    .join('');
}

/** A field as inlines: begin, code, separate, result and end, each character in a run of its own. */
export function fieldInlines(
  code: string,
  result: string | null,
  rPr: Element | null = null
): Inline[] {
  const marker = (el: Element): Inline => {
    const r = make('r');
    if (rPr) r.appendChild(rPr.cloneNode(true));
    r.appendChild(el);
    return { kind: 'hidden', el: r, rPr, wrap: null };
  };
  const instr = make('instrText');
  instr.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  instr.textContent = ` ${code.trim()} `;
  const out: Inline[] = [marker(make('fldChar', { fldCharType: 'begin' })), marker(instr)];
  if (result !== null)
    out.push(marker(make('fldChar', { fldCharType: 'separate' })), {
      kind: 'text',
      text: result,
      rPr,
      wrap: null,
    });
  out.push(marker(make('fldChar', { fldCharType: 'end' })));
  return out;
}

const switchPatterns = new Map<string, RegExp>();

/** A quoted argument of a switch such as \c "Figure", or the first quoted or bare argument after the name. */
export function switchArg(code: string, name: string): string | null {
  let re = switchPatterns.get(name);
  if (!re) {
    if (switchPatterns.size >= 64) switchPatterns.clear();
    re = new RegExp(`\\\\${name}\\s+(?:"((?:[^"\\\\]|\\\\.)*)"|(\\S+))`);
    switchPatterns.set(name, re);
  }
  const m = re.exec(code);
  return m ? (m[1] ?? m[2]).replace(/\\(.)/g, '$1') : null;
}

export const RTL_RUN = (): Element => withProp(null, 'rPr', 'rtl', make('rtl'))!;

/** A plain text inline, right to left when the text is Arabic. */
export function textInline(text: string, rPr: Element | null = null): Inline {
  const rtl = strongDirection(text) === 'rtl';
  return {
    kind: 'text',
    text,
    rPr: rtl ? withProp(rPr, 'rPr', 'rtl', make('rtl')) : rPr,
    wrap: null,
  };
}

/** A paragraph in a style (when the document has it), right to left when asked. */
export function styledParagraph(
  style: string | null,
  bidi: boolean,
  extra?: (pPr: Element | null) => Element | null
): Paragraph {
  let pPr: Element | null = null;
  if (style) pPr = withProp(pPr, 'pPr', 'pStyle', make('pStyle', { val: style }));
  if (bidi) pPr = withProp(pPr, 'pPr', 'bidi', make('bidi'));
  if (extra) pPr = extra(pPr);
  return newParagraph(pPr);
}

// ---- captions and SEQ numbering ----

export interface CaptionSpec {
  label: string;
  numbering: CaptionNumbering;
  position: CaptionPosition;
  /** Text after the number; may be empty. */
  text: string;
}

/** Word's built-in labels, and their Arabic names. */
export const CAPTION_LABELS = ['Table', 'Figure', 'Equation', 'جدول', 'شكل', 'معادلة'] as const;

const ARABIC_LETTERS = 'أبتثجحخدذرزسشصضطظعغفقكلمنهوي';

/** The SEQ identifier of a label: Word refuses spaces in it. */
export const seqIdentifier = (label: string) => label.trim().replace(/\s+/g, '_');

export const isArabic = (s: string) => strongDirection(s) === 'rtl';

/** The general formatting switch Word writes for each numbering, letters following the label's script. */
export function numberingSwitch(numbering: CaptionNumbering, label: string): string {
  if (numbering === CaptionNumbering.ArabicIndic) return 'HINDIARABIC';
  if (numbering === CaptionNumbering.Letters) return isArabic(label) ? 'ArabicAlpha' : 'ALPHABETIC';
  return 'ARABIC';
}

export function seqCode(label: string, numbering: CaptionNumbering): string {
  return `SEQ ${seqIdentifier(label)} \\* ${numberingSwitch(numbering, label)}`;
}

const lettersOf = (n: number, alphabet: string) => {
  const size = alphabet.length;
  const letter = alphabet[(n - 1) % size];
  return letter.repeat(Math.floor((n - 1) / size) + 1);
};

/** A number written in a field's \* format; unknown formats give plain digits. */
export function formatNumber(n: number, format: string | null): string {
  switch ((format ?? '').toUpperCase()) {
    case 'HINDIARABIC':
      return toArabicDigits(String(n));
    case 'ARABICALPHA':
      return lettersOf(n, ARABIC_LETTERS);
    case 'ALPHABETIC':
      return format === 'alphabetic'
        ? lettersOf(n, 'abcdefghijklmnopqrstuvwxyz')
        : lettersOf(n, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    case 'ROMAN': {
      let out = '';
      let rest = n;
      for (const [v, s] of [
        [1000, 'M'],
        [900, 'CM'],
        [500, 'D'],
        [400, 'CD'],
        [100, 'C'],
        [90, 'XC'],
        [50, 'L'],
        [40, 'XL'],
        [10, 'X'],
        [9, 'IX'],
        [5, 'V'],
        [4, 'IV'],
        [1, 'I'],
      ] as [number, string][]) {
        while (rest >= v) ((out += s), (rest -= v));
      }
      return format === 'roman' ? out.toLowerCase() : out;
    }
    default:
      return String(n);
  }
}

interface SeqCode {
  id: string;
  format: string | null;
  reset: number | null;
  repeat: boolean;
  hidden: boolean;
}

export function readSeq(code: string): SeqCode | null {
  const m = /^\s*SEQ\s+("[^"]*"|\S+)/i.exec(code);
  if (!m) return null;
  const reset = switchArg(code, 'r');
  return {
    id: m[1].replace(/"/g, ''),
    format: switchArg(code, '\\*'),
    reset: reset !== null && /^\d+$/.test(reset) ? +reset : null,
    repeat: /\\c\b/.test(code),
    hidden: /\\h\b/.test(code),
  };
}

/** A SEQ field's result where it stands: its number in the run of fields with its identifier. */
export interface SeqResult {
  p: Paragraph;
  field: FieldSpan;
  id: string;
  text: string;
}

/** Numbers every SEQ field of the paragraphs, in order, the way Word's update does. */
export function numberSeqFields(paragraphs: Iterable<Paragraph>): SeqResult[] {
  const counters = new Map<string, number>();
  const out: SeqResult[] = [];
  for (const p of paragraphs) {
    for (const f of fieldSpans(p)) {
      const seq = readSeq(f.code);
      if (!seq || f.sep < 0) continue;
      const key = seq.id.toLowerCase();
      const n =
        seq.reset !== null
          ? seq.reset
          : seq.repeat
            ? (counters.get(key) ?? 0)
            : (counters.get(key) ?? 0) + 1;
      counters.set(key, n);
      out.push({ p, field: f, id: seq.id, text: seq.hidden ? '' : formatNumber(n, seq.format) });
    }
  }
  return out;
}

/** The caption paragraph Word writes: "Label N: text" in the Caption style with a SEQ field. */
export function captionParagraph(
  spec: CaptionSpec,
  number: string,
  style: string | null,
  bidi: boolean
): Paragraph {
  const rtl = bidi || isArabic(spec.label) || isArabic(spec.text);
  const p = styledParagraph(style, rtl, pPr =>
    withProp(
      pPr,
      'pPr',
      'keepNext',
      spec.position === CaptionPosition.Above ? make('keepNext') : null
    )
  );
  const run = rtl ? RTL_RUN() : null;
  p.inlines.push(
    { kind: 'text', text: `${spec.label.trim()} `, rPr: run, wrap: null },
    ...fieldInlines(seqCode(spec.label, spec.numbering), number, run)
  );
  const text = spec.text.trim();
  if (text) p.inlines.push({ kind: 'text', text: `: ${text}`, rPr: run, wrap: null });
  return p;
}

/** The identifier of the first SEQ field of a paragraph: the label of a caption. */
export function captionLabel(p: Paragraph): string | null {
  for (const f of fieldSpans(p)) {
    const seq = readSeq(f.code);
    if (seq) return seq.id;
  }
  return null;
}

const labelsByParagraph = new WeakMap<
  Paragraph,
  { rev: number; inlines: Inline[]; label: string | null }
>();

/** Caption labels used in the document, by SEQ identifier, built-in ones first. */
export function usedLabels(paragraphs: Iterable<Paragraph>): string[] {
  const seen = new Set<string>();
  for (const p of paragraphs) {
    let hit = labelsByParagraph.get(p);
    if (!hit || hit.rev !== p.rev || hit.inlines !== p.inlines) {
      hit = { rev: p.rev, inlines: p.inlines, label: captionLabel(p) };
      labelsByParagraph.set(p, hit);
    }
    if (hit.label) seen.add(hit.label.replace(/_/g, ' '));
  }
  return [...seen];
}

/** Text of a caption for a table of figures entry: the whole paragraph, tabs and objects as spaces. */
export const captionText = (p: Paragraph) =>
  cachedParagraphText(p)
    .replace(/[\t\n￼]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const figuresCode = (label: string) => `TOC \\h \\z \\c "${seqIdentifier(label)}"`;

export type { IndexColumns, IndexEntry, IndexGroup, IndexItem, IndexMark, IndexOptions } from './references-index';
export { buildIndex, indexCode, indexParagraphs, readIndexColumns, readXe, xeCode } from './references-index';
