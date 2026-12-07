/**
 * Logical order for glyphs found in visual (left to right) order, with the Unicode Bidirectional
 * Algorithm of the TrueType module. The paragraph direction is the majority of strong characters;
 * levels are resolved on the best guess of the logical sequence (the visual one, reversed for a
 * right-to-left paragraph) and the runs above the paragraph level are turned back.
 */
import { reorder, resolveLevels } from '../fonts/truetype';
import { TextDirection } from '../enums/content-text-direction.enum';
import type { LevelDirection } from '../types/content-level-direction.types';

const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const COMBINING_MARK = /[ً-ٰٟۖ-ۭ]/;
const LTR_CHAR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;
const NORMALIZE = /[ﬀ-ﭏﭐ-﷿ﹰ-﻿  -  ]/;

/** Ligatures, Arabic presentation forms and odd spaces as plain characters. */
export function normalizeGlyphText(text: string): string {
  return NORMALIZE.test(text) ? text.normalize('NFKC') : text;
}

/**
 * Whether a glyph's ToUnicode text is several right-to-left characters, which fonts write in
 * visual order for pdf.js and PDFium (they reverse right-to-left text one character at a time).
 * A single code point that normalization expands (a lam-alef presentation form) is already logical.
 */
export function isVisualRtlSequence(unicode: string): boolean {
  let count = 0;
  for (const ch of unicode) {
    if (!RTL_CHAR.test(ch)) return false;
    if (!COMBINING_MARK.test(ch)) count++;
  }
  return count > 1;
}

/** A unit's text in logical order: reversed when it is a visual right-to-left sequence in a right-to-left run. */
export function logicalUnitText(text: string, visual: boolean, inRtlRun: boolean): string {
  if (!visual || !inRtlRun || text.length < 2) return text;
  const clusters: string[] = [];
  for (const ch of text) {
    if (COMBINING_MARK.test(ch) && clusters.length) clusters[clusters.length - 1] += ch;
    else clusters.push(ch);
  }
  return clusters.reverse().join('');
}
/**
 * The logical order of units seen in visual order, the paragraph direction, and for each unit
 * (by its visual index) whether it sits in a right-to-left run.
 */
export function visualToLogical<T>(
  units: readonly T[],
  textOf: (unit: T) => string
): { order: number[]; dir: TextDirection; rtl: boolean[] } {
  let joined = '';
  for (const unit of units) joined += textOf(unit);
  const ltr = () => ({
    order: units.map((_, i) => i),
    dir: TextDirection.Ltr,
    rtl: units.map(() => false),
  });
  if (!RTL_CHAR.test(joined)) return ltr();
  let rtlCount = 0;
  let ltrCount = 0;
  const cps = units.map(unit => {
    const text = textOf(unit);
    if (RTL_CHAR.test(text)) rtlCount++;
    else if (LTR_CHAR.test(text)) ltrCount++;
    return text.codePointAt(0) ?? 0x20;
  });
  const identity = units.map((_, i) => i);
  if (!rtlCount) return ltr();
  const isRtl = rtlCount > ltrCount;
  const guess = isRtl ? identity.slice().reverse() : identity;
  const { levels } = resolveLevels(
    guess.map(i => cps[i]),
    (isRtl ? TextDirection.Rtl : TextDirection.Ltr) as unknown as LevelDirection
  );
  const base = isRtl ? 1 : 0;
  const relative = Array.from(levels, level => Math.max(0, level - base));
  const order = reorder(relative).map(k => guess[k]);
  const rtl = new Array<boolean>(units.length).fill(false);
  guess.forEach((unit, k) => (rtl[unit] = (levels[k] & 1) === 1));
  return { order, dir: isRtl ? TextDirection.Rtl : TextDirection.Ltr, rtl };
}
