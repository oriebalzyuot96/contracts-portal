import { Block, Paragraph, walkParagraphs } from '../model';
import type { StyleSheet } from '../styles';
import { attr, child, make, numAttr, W_NS, withProp } from '../xml';
import {
  BODY_OUTLINE_LEVEL,
  COMPLEX_FONT_ATTRS,
  COMPLEX_LETTERS,
  LATIN_FONT_ATTRS,
  LATIN_LETTERS,
  SIZE_SNAP_POINTS,
  SYMBOL_FONTS,
} from './improve.constants';
import type { FontFindings, FontFix } from './improve.types';

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;
const isSymbol = (font: string) => SYMBOL_FONTS.includes(font.toLowerCase());
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function tally<K>(into: Map<K, number>, key: K, n: number): void {
  if (n) into.set(key, (into.get(key) ?? 0) + n);
}

function most<K>(of: Map<K, number>): K | null {
  let best: K | null = null;
  let top = 0;
  for (const [key, n] of of)
    if (n > top) {
      best = key;
      top = n;
    }
  return best;
}

function isBody(p: Paragraph, styles: StyleSheet): boolean {
  const level = styles.para(p.pPr).outlineLvl;
  return level === undefined || level >= BODY_OUTLINE_LEVEL;
}

function withFonts(rPr: Element | null, drop: readonly string[], set: Record<string, string>): Element | null {
  const fonts = (child(rPr, 'rFonts')?.cloneNode(false) as Element | undefined) ?? make('rFonts');
  for (const name of drop) fonts.removeAttributeNS(W_NS, name);
  for (const [name, value] of Object.entries(set)) fonts.setAttributeNS(W_NS, 'w:' + name, value);
  return withProp(rPr, 'rPr', 'rFonts', fonts.attributes.length ? fonts : null);
}

/** The run's size property snapped to the body size when it is close to it but not on it. */
function snapSize(rPr: Element | null, name: 'sz' | 'szCs', size: number): Element | null {
  const own = numAttr(child(rPr, name), 'val');
  if (own === null || own === size * 2 || Math.abs(own / 2 - size) > SIZE_SNAP_POINTS) return rPr;
  return withProp(rPr, 'rPr', name, make(name, { val: String(size * 2) }));
}

/**
 * The fonts and size most of the body text uses (headings left out), and the runs that set a
 * different font, or a size within a point of the body's, on themselves. A run's override is
 * dropped when its style then gives the body font, and set to the body font when it does not.
 * Symbol fonts are never replaced.
 */
export function findMixedFonts(blocks: Block[], styles: StyleSheet): FontFindings {
  const latinUse = new Map<string, number>();
  const complexUse = new Map<string, number>();
  const sizeUse = new Map<number, number>();
  const body = [...walkParagraphs(blocks)].filter(p => isBody(p, styles));
  for (const p of body)
    for (const inl of p.inlines) {
      if (inl.kind !== 'text') continue;
      const style = styles.run(inl.rPr, p.pPr);
      const latin = count(inl.text, LATIN_LETTERS);
      const complex = count(inl.text, COMPLEX_LETTERS);
      if (!isSymbol(style.font)) tally(latinUse, style.font, latin);
      if (!isSymbol(style.fontCs)) tally(complexUse, style.fontCs, complex);
      tally(sizeUse, style.size, latin);
      tally(sizeUse, style.sizeCs, complex);
    }
  const found: FontFindings = { latin: most(latinUse), complex: most(complexUse), size: most(sizeUse), fixes: [] };
  for (const p of body)
    for (const inl of p.inlines) {
      if (inl.kind !== 'text' || !inl.rPr) continue;
      const rPr = fixedRun(inl.rPr, inl.text, p, styles, found);
      if (rPr !== inl.rPr) found.fixes.push({ para: p, inline: inl, rPr });
    }
  return found;
}

function fixedRun(rPr: Element, text: string, p: Paragraph, styles: StyleSheet, body: FontFindings): Element | null {
  const style = styles.run(rPr, p.pPr);
  const own = child(rPr, 'rFonts');
  let next: Element | null = rPr;
  if (body.latin && count(text, LATIN_LETTERS) && LATIN_FONT_ATTRS.some(a => attr(own, a)) && !isSymbol(style.font) && !same(style.font, body.latin)) {
    next = withFonts(next, LATIN_FONT_ATTRS, {});
    if (!same(styles.run(next, p.pPr).font, body.latin)) next = withFonts(next, [], { ascii: body.latin, hAnsi: body.latin });
  }
  if (body.complex && count(text, COMPLEX_LETTERS) && COMPLEX_FONT_ATTRS.some(a => attr(own, a)) && !isSymbol(style.fontCs) && !same(style.fontCs, body.complex)) {
    next = withFonts(next, COMPLEX_FONT_ATTRS, {});
    if (!same(styles.run(next, p.pPr).fontCs, body.complex)) next = withFonts(next, [], { cs: body.complex });
  }
  if (body.size !== null) next = snapSize(snapSize(next, 'sz', body.size), 'szCs', body.size);
  return next;
}

/** Gives each run its fixed properties. Returns how many runs changed. */
export function unifyFonts(found: readonly FontFix[], touch: (p: Paragraph) => void): number {
  for (const fix of found) {
    fix.inline.rPr = fix.rPr;
    touch(fix.para);
  }
  return found.length;
}
