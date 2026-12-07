import { Block, Paragraph, setPPr, walkParagraphs } from '../model';
import type { StyleSheet } from '../styles';
import { attr, child, numAttr, W_NS, withProp } from '../xml';
import { COMPLEX_LETTERS, FIXED_LINE_RULES, LINE_RATIO_MAX, LINE_RATIO_MIN, TWIPS_PER_POINT } from './improve.constants';
import type { TouchParagraph } from './improve.types';

const has = (text: string, letters: RegExp) => text.search(letters) >= 0;

/** The largest font size of the paragraph's text in points; the paragraph mark's size when it has no text. */
function largestSize(p: Paragraph, styles: StyleSheet): number {
  let max = 0;
  for (const inl of p.inlines) {
    if (inl.kind !== 'text' || !inl.text) continue;
    const style = styles.run(inl.rPr, p.pPr);
    const complex = has(inl.text, COMPLEX_LETTERS);
    max = Math.max(max, complex ? style.sizeCs : 0, !complex || inl.text.replace(COMPLEX_LETTERS, '').trim() ? style.size : 0);
  }
  return max || styles.run(child(p.pPr, 'rPr'), p.pPr).size;
}

/**
 * Paragraphs with a fixed line height of their own (w:spacing w:lineRule exact or atLeast) that is
 * smaller than the text or far larger than it.
 */
export function findOddSpacing(blocks: Block[], styles: StyleSheet): Paragraph[] {
  const out: Paragraph[] = [];
  for (const p of walkParagraphs(blocks)) {
    const spacing = child(p.pPr, 'spacing');
    const line = numAttr(spacing, 'line');
    if (line === null || !FIXED_LINE_RULES.includes(attr(spacing, 'lineRule') ?? '')) continue;
    const ratio = line / (largestSize(p, styles) * TWIPS_PER_POINT);
    if (ratio < LINE_RATIO_MIN || ratio > LINE_RATIO_MAX) out.push(p);
  }
  return out;
}

/** Drops the paragraphs' own line height so their style's applies; space before and after stay. Returns how many changed. */
export function clearOddSpacing(found: readonly Paragraph[], touch: TouchParagraph): number {
  for (const p of found) {
    const next = child(p.pPr, 'spacing')!.cloneNode(false) as Element;
    next.removeAttributeNS(W_NS, 'line');
    next.removeAttributeNS(W_NS, 'lineRule');
    setPPr(p, withProp(p.pPr, 'pPr', 'spacing', next.attributes.length ? next : null));
    touch(p);
  }
  return found.length;
}
