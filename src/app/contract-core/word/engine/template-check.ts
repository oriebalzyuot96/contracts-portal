import { Block, cachedParagraphText, inlineLength, Paragraph, paragraphList } from './model';
import {
  DEFAULT_PLACEHOLDER_SYNTAX,
  paragraphHits,
  PlaceholderSyntax,
} from './placeholders';
import { normalizeArabic } from './completion';
import type { SignatureField, Signer } from './fields';
import { attr, child, W_NS } from './xml';
import { Severity } from './template-check.enum';
import { PlaceholderKind } from './placeholders.enum';

export { Severity };

/** Problems a template can have before it is saved and used to generate contracts. */
export type TemplateRule =
  | 'unclosedRepeat'
  | 'strayClose'
  | 'strayMark'
  | 'unknownKey'
  | 'brokenRef'
  | 'numberDuplicate'
  | 'numberSkip'
  | 'emptyHeading'
  | 'signatureMissing'
  | 'unusedTerm';

export interface TemplateIssue {
  rule: TemplateRule;
  severity: Severity;
  /** Paragraph to go to, or null for a document-wide problem. */
  pid: number | null;
  start: number;
  end: number;
  /** What the problem is about: a key, a bookmark, a number, a term or a recipient. */
  subject: string;
}

export interface TemplateCheckInput {
  blocks: Block[];
  syntax?: PlaceholderSyntax;
  /** Keys the template may use (from the host); empty means any key is accepted. */
  knownKeys?: readonly string[];
  headingLevel: (p: Paragraph) => number | null;
  /** Whether a run of the paragraph is bold, by inline index. */
  isBold?: (p: Paragraph, inline: number) => boolean;
  fields?: readonly SignatureField[];
  signers?: readonly Signer[];
}

const SEVERITY: Record<TemplateRule, Severity> = {
  unclosedRepeat: Severity.Error,
  strayClose: Severity.Error,
  strayMark: Severity.Error,
  unknownKey: Severity.Warning,
  brokenRef: Severity.Error,
  numberDuplicate: Severity.Warning,
  numberSkip: Severity.Warning,
  emptyHeading: Severity.Warning,
  signatureMissing: Severity.Error,
  unusedTerm: Severity.Warning,
};

const issue = (
  rule: TemplateRule,
  pid: number | null,
  subject: string,
  start = 0,
  end = 0
): TemplateIssue => ({ rule, severity: SEVERITY[rule], pid, start, end, subject });

export function checkTemplate(input: TemplateCheckInput): TemplateIssue[] {
  const syntax = input.syntax ?? DEFAULT_PLACEHOLDER_SYNTAX;
  const paras = paragraphList(input.blocks);
  const levels = new Map<Paragraph, number | null>();
  const headingLevel = (p: Paragraph): number | null => {
    let level = levels.get(p);
    if (level === undefined) {
      level = input.headingLevel(p);
      levels.set(p, level);
    }
    return level;
  };
  const out: TemplateIssue[] = [
    ...placeholderIssues(paras, syntax, input.knownKeys ?? []),
    ...referenceIssues(paras),
    ...numberingIssues(paras, headingLevel),
    ...paras
      .filter(
        p => headingLevel(p) !== null && !cachedParagraphText(p).replace(/[\s￼]/g, '')
      )
      .map(p => issue('emptyHeading', p.id, '')),
    ...signatureIssues(input.fields ?? [], input.signers ?? []),
    ...termIssues(paras, headingLevel, input.isBold ?? (() => false)),
  ];
  const order = new Map(paras.map((p, i) => [p.id, i]));
  return out.sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === Severity.Error ? -1 : 1) ||
      (order.get(a.pid ?? -1) ?? -1) - (order.get(b.pid ?? -1) ?? -1)
  );
}

// ---- placeholders ----

function placeholderIssues(
  paras: Paragraph[],
  syntax: PlaceholderSyntax,
  knownKeys: readonly string[]
): TemplateIssue[] {
  const out: TemplateIssue[] = [];
  const known = new Set(knownKeys);
  const open: { key: string; pid: number; start: number; end: number }[] = [];
  const hitsOf = paras.map(p => paragraphHits(p, syntax));
  for (const hits of hitsOf)
    for (const h of hits) {
      if (h.kind === PlaceholderKind.Open)
        open.push({ key: h.key, pid: h.para.id, start: h.start, end: h.end });
      else if (h.kind === PlaceholderKind.Close) {
        let at = open.length - 1;
        while (at >= 0 && open[at].key !== h.key) at--;
        if (at < 0) out.push(issue('strayClose', h.para.id, h.key, h.start, h.end));
        else {
          for (const o of open.slice(at + 1))
            out.push(issue('unclosedRepeat', o.pid, o.key, o.start, o.end));
          open.length = at;
        }
      }
      if (known.size && !known.has(h.key))
        out.push(issue('unknownKey', h.para.id, h.key, h.start, h.end));
    }
  for (const o of open) out.push(issue('unclosedRepeat', o.pid, o.key, o.start, o.end));
  const marks = [...new Set([syntax.start, syntax.end])];
  const masksMayMatch = marks.some(mark => mark.includes(' '));
  paras.forEach((p, n) => {
    const raw = cachedParagraphText(p);
    if (!masksMayMatch && !marks.some(mark => raw.includes(mark))) return;
    const hits = hitsOf[n];
    let text = raw;
    if (hits.length) {
      const parts: string[] = [];
      let at = 0;
      for (const h of hits) {
        parts.push(raw.slice(at, h.start), ' '.repeat(h.end - h.start));
        at = h.end;
      }
      parts.push(raw.slice(at));
      text = parts.join('');
    }
    for (const mark of marks) {
      for (let i = text.indexOf(mark); i >= 0; i = text.indexOf(mark, i + mark.length)) {
        out.push(issue('strayMark', p.id, mark, i, i + mark.length));
      }
    }
  });
  return out;
}

// ---- cross-references and bookmarks ----

function referenceIssues(paras: Paragraph[]): TemplateIssue[] {
  const names = new Set<string>();
  // Bookmarks that enclose nothing: what a deleted caption leaves behind. A cross-reference to one has no text to show.
  const open = new Map<string, { name: string; empty: boolean }>();
  const filled = new Set<string>();
  const empty = new Set<string>();
  const refs: { name: string; pid: number; needsText: boolean }[] = [];
  const seen = new Set<string>();
  const addRef = (name: string, pid: number, needsText = false) => {
    refs.push({ name, pid, needsText });
    seen.add(`${pid}\u0000${name}`);
  };
  for (const p of paras) {
    let code: string | null = null;
    for (const inl of p.inlines) {
      if (inlineLength(inl) > 0) for (const b of open.values()) b.empty = false;
      if (inl.kind !== 'hidden') continue;
      const el = inl.el;
      if (el.localName === 'bookmarkStart') {
        const name = attr(el, 'name') ?? '';
        names.add(name);
        open.set(attr(el, 'id') ?? name, { name, empty: true });
      }
      if (el.localName === 'bookmarkEnd') {
        const id = attr(el, 'id') ?? '';
        const b = open.get(id);
        if (b) (b.empty ? empty : filled).add(b.name);
        open.delete(id);
      }
      if (!el.firstElementChild) continue;
      const fld = attr(el.getElementsByTagNameNS(W_NS, 'fldChar')[0] ?? null, 'fldCharType');
      if (fld === 'begin') code = '';
      const instr = el.getElementsByTagNameNS(W_NS, 'instrText')[0];
      if (instr && code !== null) code += instr.textContent ?? '';
      if (fld === 'separate' || fld === 'end') {
        const m = code && /^\s*(REF|PAGEREF|NOTEREF)\s+([^\s\\]+)/i.exec(code);
        if (m) addRef(m[2], p.id, m[1].toUpperCase() === 'REF');
        code = null;
      }
    }
    for (const b of open.values()) b.empty = false;
    for (const inl of p.inlines) {
      for (let w = inl.wrap; w; w = w.parent) {
        const anchor = w.el.localName === 'hyperlink' ? attr(w.el, 'anchor') : null;
        if (anchor && !seen.has(`${p.id}\u0000${anchor}`)) addRef(anchor, p.id);
      }
    }
  }
  for (const b of open.values()) filled.add(b.name);
  const gone = (r: { name: string; needsText: boolean }) =>
    !names.has(r.name) || (r.needsText && empty.has(r.name) && !filled.has(r.name));
  return refs.filter(gone).map(r => issue('brokenRef', r.pid, r.name));
}
// ---- clause numbering ----

const ORDINALS: Record<string, number> = {
  الاول: 1,
  الثاني: 2,
  الثالث: 3,
  الرابع: 4,
  الخامس: 5,
  السادس: 6,
  السابع: 7,
  الثامن: 8,
  التاسع: 9,
  العاشر: 10,
  'الحادي عشر': 11,
  'الثاني عشر': 12,
  'الثالث عشر': 13,
  'الرابع عشر': 14,
  'الخامس عشر': 15,
  الاولي: 1,
  الثانيه: 2,
  الثالثه: 3,
  الرابعه: 4,
  الخامسه: 5,
  السادسه: 6,
  السابعه: 7,
  الثامنه: 8,
  التاسعه: 9,
  العاشره: 10,
};
const KEYWORD =
  /^(البند|المادة|المادّة|الفقرة|clause|article|section)\s+([0-9٠-٩]+|[ء-ي]+(?:\s+عشر[ةه]?)?)(?=$|[\s.:)\-–])/i;
const BARE = /^([0-9٠-٩]{1,3})\s*[.)\-–]\s+\S/;

/** The clause number a paragraph starts with, and the kind of numbering (its keyword, or bare digits). */
export function clauseNumber(text: string): { kind: string; n: number } | null {
  const t = text.trim();
  const m = KEYWORD.exec(t);
  if (m) {
    const word = m[2].replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
    const n = /^\d+$/.test(word)
      ? +word
      : (ORDINALS[normalizeArabic(word).replace(/\s+/g, ' ')] ??
        ORDINALS[normalizeArabic(word).replace(/\s+عشر[ةه]?$/, ' عشر')]);
    return n ? { kind: normalizeArabic(m[1]).toLowerCase(), n } : null;
  }
  const b = BARE.exec(t);
  return b
    ? { kind: '#', n: +b[1].replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)) }
    : null;
}

function numberingIssues(
  paras: Paragraph[],
  headingLevel: (p: Paragraph) => number | null
): TemplateIssue[] {
  const out: TemplateIssue[] = [];
  const last = new Map<string, { n: number; seen: Set<number> }>();
  for (const p of paras) {
    const found = clauseNumber(cachedParagraphText(p));
    // Bare "1." numbering only counts on headings; body lists restart too often to judge.
    if (!found || (found.kind === '#' && headingLevel(p) === null)) continue;
    const seq = last.get(found.kind) ?? { n: 0, seen: new Set<number>() };
    if (seq.seen.has(found.n)) out.push(issue('numberDuplicate', p.id, String(found.n)));
    else if (found.n > seq.n + 1) out.push(issue('numberSkip', p.id, String(seq.n + 1)));
    seq.seen.add(found.n);
    seq.n = Math.max(seq.n, found.n);
    last.set(found.kind, seq);
  }
  return out;
}

// ---- signatures ----

function signatureIssues(
  fields: readonly SignatureField[],
  signers: readonly Signer[]
): TemplateIssue[] {
  if (!fields.length) return [];
  return signers
    .filter(s => !fields.some(f => f.signerId === s.id && f.type === 'Signature'))
    .map(s => issue('signatureMissing', null, s.name || s.id));
}

// ---- defined terms ----

const DEFINITIONS = /(التعريفات|تعريفات|التعاريف|definitions|interpretation)/i;
const QUOTED = /[«“"]([^«»“”"\n]{2,60})[»”"]/g;

/** Terms a Definitions clause defines: quoted, or bold, in the paragraphs under its heading. */
export function definedTerms(
  paras: Paragraph[],
  headingLevel: (p: Paragraph) => number | null,
  isBold: (p: Paragraph, inline: number) => boolean
): { term: string; pid: number; end: number }[] {
  const start = paras.findIndex(
    p => headingLevel(p) !== null && DEFINITIONS.test(cachedParagraphText(p))
  );
  if (start < 0) return [];
  const level = headingLevel(paras[start])!;
  let end = paras.findIndex((p, i) => i > start && (headingLevel(p) ?? 99) <= level);
  if (end < 0) end = paras.length;
  const out: { term: string; pid: number; end: number }[] = [];
  const seen = new Set<string>();
  const add = (term: string, pid: number) => {
    const t = term.trim().replace(/[:：]$/, '');
    if (t.length < 2) return;
    const key = normalizeArabic(t);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ term: t, pid, end });
  };
  for (let i = start + 1; i < end; i++) {
    const p = paras[i];
    for (const m of cachedParagraphText(p).matchAll(QUOTED)) add(m[1], p.id);
    let run = '';
    p.inlines.forEach((inl, k) => {
      if (inl.kind === 'text' && isBold(p, k)) run += inl.text;
      else if (inl.kind === 'text' || inl.kind === 'tab' || inl.kind === 'break') {
        if (run.trim().length <= 60) add(run, p.id);
        run = '';
      }
    });
    if (run.trim().length <= 60) add(run, p.id);
  }
  return out;
}

const foldedTexts = new WeakMap<Paragraph, { text: string; folded: string }>();

function foldedText(p: Paragraph): string {
  const text = cachedParagraphText(p);
  const hit = foldedTexts.get(p);
  if (hit && hit.text === text) return hit.folded;
  const folded = normalizeArabic(text).toLowerCase();
  foldedTexts.set(p, { text, folded });
  return folded;
}

function termIssues(
  paras: Paragraph[],
  headingLevel: (p: Paragraph) => number | null,
  isBold: (p: Paragraph, inline: number) => boolean
): TemplateIssue[] {
  const terms = definedTerms(paras, headingLevel, isBold);
  if (!terms.length) return [];
  const rest = paras.slice(terms[0].end).map(foldedText);
  const keys = terms.map(t => normalizeArabic(t.term).toLowerCase());
  const used = keys.map(
    key => !key || (key.includes('\n') && rest.join('\n').includes(key))
  );
  let left = used.filter(u => !u).length;
  for (let i = 0; i < rest.length && left; i++) {
    const text = rest[i];
    keys.forEach((key, k) => {
      if (!used[k] && text.includes(key)) {
        used[k] = true;
        left--;
      }
    });
  }
  return terms.filter((_, k) => !used[k]).map(t => issue('unusedTerm', t.pid, t.term));
}

/** Whether direct run formatting makes an inline bold (w:b or w:bCs on). */
export function directBold(rPr: Element | null): boolean {
  for (const name of ['b', 'bCs']) {
    const el = child(rPr, name);
    if (el && !['0', 'false', 'off'].includes(attr(el, 'val') ?? 'true')) return true;
  }
  return false;
}
