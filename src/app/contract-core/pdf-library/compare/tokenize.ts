/**
 * Splits extracted text into comparable words. Arabic-aware: joiners and marks stay inside a
 * word, Arabic punctuation separates words, and the matching key can ignore tashkeel, tatweel,
 * alef variants and digit shapes so that a re-typeset contract does not show as rewritten.
 */
import { TextDirection } from '../enums/content-text-direction.enum';
import type { Point, Quad } from '../content/geometry';
import type { PageText } from '../content/text';
import { CompareErrorCode } from '../enums/compare-error-code.enum';
import { PdfCompareError } from './compare.errors';
import { COMPARE_LIMITS } from '../constants/compare.constants';
import type { CompareToken, DocumentTokens, NormalizeOptions, PlainPage } from '../types/compare.types';
import type { Piece } from '../models/compare-piece.model';

const WORD =
  /[\p{L}\p{M}\p{N}‌‍]+(?:(?:['’_-]|(?<=\p{N})[.,٫٬/:](?=\p{N}))[\p{L}\p{M}\p{N}‌‍]+)*|[^\s]/gu;
const TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۤۧۨ-ۭ]/g;
const INVISIBLE = /[​-‏‪-‮⁠⁦-⁩﻿­]/g;
const ALEF_FORMS = /[آأإٱ]/g;
const YEH_FORMS = /[ىی]/g;
const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
const HAS_WORD_CHAR = /[\p{L}\p{N}]/u;
const NEEDS_FOLDING = /[^\u0000-ɏ]/;

/** The form two words are matched on. Empty when nothing comparable is left. */
export function normalizeWord(text: string, options: NormalizeOptions = {}): string {
  let key = text;
  if ((options.foldCompatibility ?? true) && NEEDS_FOLDING.test(key)) key = key.normalize('NFKC');
  key = key.replace(INVISIBLE, '');
  if (options.stripTashkeel ?? true) key = key.replace(TASHKEEL, '');
  if (options.stripTatweel ?? true) key = key.replace(/ـ/g, '');
  if (options.unifyAlef ?? true) key = key.replace(ALEF_FORMS, 'ا');
  if (options.unifyYeh) key = key.replace(YEH_FORMS, 'ي');
  if (options.unifyTehMarbuta) key = key.replace(/ة/g, 'ه');
  if (options.unifyDigits ?? true) {
    key = key.replace(ARABIC_DIGITS, d => String(d.charCodeAt(0) & 0xf));
  }
  if (options.ignoreCase) key = key.toLowerCase();
  key = key.trim();
  if (options.ignorePunctuation && !HAS_WORD_CHAR.test(key)) return '';
  return key;
}
/** The words and punctuation marks of a string, with their character ranges. */
export function splitWords(text: string): Piece[] {
  const pieces: Piece[] = [];
  WORD.lastIndex = 0;
  for (let m = WORD.exec(text); m; m = WORD.exec(text)) {
    const cut = m[0].slice(0, COMPARE_LIMITS.maxWordLength);
    pieces.push({ text: cut, start: m.index, end: m.index + m[0].length });
  }
  return pieces;
}

const mix = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** The part of a word's quad between two fractions of its length along the baseline. */
export function sliceQuad(quad: Quad, from: number, to: number, rtl: boolean): Quad {
  const a = rtl ? 1 - to : from;
  const b = rtl ? 1 - from : to;
  return [
    mix(quad[0], quad[1], a),
    mix(quad[0], quad[1], b),
    mix(quad[3], quad[2], b),
    mix(quad[3], quad[2], a),
  ];
}

class TokenCollector {
  readonly tokens: CompareToken[] = [];
  readonly pageStarts: number[] = [];
  line = 0;

  constructor(private readonly options: NormalizeOptions) {}

  startPage(): void {
    this.pageStarts.push(this.tokens.length);
  }

  add(text: string, pageIndex: number, quad?: Quad, rtl = false): void {
    const pieces = splitWords(text);
    for (const piece of pieces) {
      const key = normalizeWord(piece.text, this.options);
      if (!key) continue;
      if (this.tokens.length >= COMPARE_LIMITS.maxWords) {
        throw new PdfCompareError(
          CompareErrorCode.TooManyWords,
          `A document has more than ${COMPARE_LIMITS.maxWords} words`
        );
      }
      const whole = pieces.length === 1 || !quad || text.length === 0;
      const part = whole
        ? quad
        : sliceQuad(quad, piece.start / text.length, piece.end / text.length, rtl);
      this.tokens.push({ text: piece.text, key, pageIndex, line: this.line, quad: part });
    }
  }

  finish(pageCount: number): DocumentTokens {
    this.pageStarts.push(this.tokens.length);
    return { pageCount, tokens: this.tokens, pageStarts: this.pageStarts };
  }
}

function checkPageCount(count: number): void {
  if (count > COMPARE_LIMITS.maxPages) {
    throw new PdfCompareError(
      CompareErrorCode.TooManyPages,
      `A document has more than ${COMPARE_LIMITS.maxPages} pages`
    );
  }
}

/** Tokens of a document from its extracted pages (`undefined` for a page that could not be read). */
export function tokenizePages(
  pages: readonly (PageText | undefined)[],
  options: NormalizeOptions = {}
): DocumentTokens {
  checkPageCount(pages.length);
  const collector = new TokenCollector(options);
  pages.forEach((page, pageIndex) => {
    collector.startPage();
    for (const line of page?.lines ?? []) {
      const rtl = line.dir === TextDirection.Rtl;
      for (const word of line.words) collector.add(word.text, pageIndex, word.quad, rtl);
      collector.line++;
    }
  });
  return collector.finish(pages.length);
}

/** Tokens of plain text pages (one line per text line, no geometry). */
export function tokenizePlainPages(
  pages: readonly PlainPage[],
  options: NormalizeOptions = {}
): DocumentTokens {
  checkPageCount(pages.length);
  const collector = new TokenCollector(options);
  pages.forEach((page, pageIndex) => {
    collector.startPage();
    for (const line of page.text.split(/\r\n|\r|\n/)) {
      collector.add(line, pageIndex);
      collector.line++;
    }
  });
  return collector.finish(pages.length);
}
