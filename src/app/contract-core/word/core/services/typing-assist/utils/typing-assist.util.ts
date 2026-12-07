import { normalizeArabic } from '../../../../engine/completion';
import { LTR_CHAR, RTL_CHAR } from '../../../../engine/direction';
import type { Editor } from '../../../../engine/editor';
import { Block, cachedParagraphText, Paragraph, paragraphText, walkParagraphs } from '../../../../engine/model';
import { definedTerms, directBold } from '../../../../engine/template-check';
import { DEFINITIONS_HEADING } from '../constants';

export function count(text: string, value: string): number {
  if (!value) return text.split(value).length - 1;
  let n = 0;
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + value.length)) n++;
  return n;
}

/** The direction of the last strongly directional character; every such character is in the BMP. */
export function lastStrongDirection(text: string): 'rtl' | 'ltr' | null {
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i];
    if (RTL_CHAR.test(ch)) return 'rtl';
    if (LTR_CHAR.test(ch)) return 'ltr';
  }
  return null;
}

/** Paragraph texts from the start of the document until `budget` characters have been read. */
export function* leadingTexts(blocks: Block[], budget: number): Generator<string> {
  let read = 0;
  for (const p of walkParagraphs(blocks)) {
    if (read > budget) return;
    const text = paragraphText(p);
    read += text.length;
    yield text;
  }
}

/** The character ranges of a paragraph that are bold by direct formatting. */
export function boldRanges(p: Paragraph): [number, number][] {
  const bold: [number, number][] = [];
  let off = 0;
  p.inlines.forEach(inl => {
    const len = inl.kind === 'text' ? inl.text.length : 0;
    if (len && directBold(inl.rPr)) bold.push([off, off + len]);
    off += inl.kind === 'text' ? len : inl.kind === 'hidden' || inl.kind === 'anchor' ? 0 : 1;
  });
  return bold;
}

/** One walk for the TOC field and the index entries (XE fields). */
export function scanFieldCodes(body: Block[]): { toc: boolean; indexed: Set<string> } {
  const indexed = new Set<string>();
  let toc = false;
  for (const p of walkParagraphs(body)) {
    for (const inl of p.inlines) {
      if (inl.kind !== 'hidden') continue;
      const code = inl.el.textContent ?? '';
      if (!toc && /\bTOC\b/.test(code)) toc = true;
      const m = /XE\s+"([^"]+)"/.exec(code);
      if (m) indexed.add(normalizeArabic(m[1].split(':')[0]).toLowerCase());
    }
  }
  return { toc, indexed };
}

/** Every paragraph's text, whether the document defines terms, and which paragraphs sit in a definitions section. */
export function paragraphFacts(ed: Editor): {
  texts: Map<number, string>;
  defined: boolean;
  definitions: Map<number, boolean>;
} {
  const paras = ed.paragraphs();
  const texts = new Map<number, string>();
  for (const x of paras) texts.set(x.id, cachedParagraphText(x));
  const defined =
    definedTerms(
      paras,
      x => ed.headingLevel(x),
      (x, i) => directBold(x.inlines[i].rPr)
    ).length > 0;
  const definitions = new Map<number, boolean>();
  if (defined) {
    let under = false;
    for (const x of paras) {
      definitions.set(x.id, under);
      if (ed.headingLevel(x) !== null) under = DEFINITIONS_HEADING.test(texts.get(x.id) ?? '');
    }
  }
  return { texts, defined, definitions };
}
