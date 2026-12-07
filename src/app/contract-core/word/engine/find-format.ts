/**
 * Find by format: text that is bold, italic, underlined, struck through, highlighted, in a font, or
 * in a paragraph style. With no text to find, every stretch of text in the format is a hit; with
 * text, only the hits whose characters all have the format count.
 */
import { Inline, inlineLength, Paragraph } from './model';
import type { StyleSheet } from './styles';
import type { RunStyle } from './styles.types';

export interface FindFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** Text with a highlight or a shading colour. */
  highlight?: boolean;
  /** Part of a font name, ignoring case. */
  font?: string;
  /** Style id of the paragraph. */
  style?: string;
}

export const formatActive = (f: FindFormat | undefined): f is FindFormat =>
  !!f && (!!f.bold || !!f.italic || !!f.underline || !!f.strike || !!f.highlight || !!f.font?.trim() || !!f.style);

interface FormatRun {
  start: number;
  end: number;
  ok: boolean;
}

function runMatches(s: RunStyle, f: FindFormat): boolean {
  if (f.bold && !s.bold && !s.boldCs) return false;
  if (f.italic && !s.italic && !s.italicCs) return false;
  if (f.underline && (!s.underline || s.underline === 'none')) return false;
  if (f.strike && !s.strike && !s.dstrike) return false;
  if (f.highlight && !s.background && !s.shade) return false;
  const font = f.font?.trim().toLowerCase();
  if (font && !`${s.font} ${s.fontCs}`.toLowerCase().includes(font)) return false;
  return true;
}

const rPrOf = (i: Inline): Element | null => i.rPr;

/** The paragraph's text split where the format changes: each stretch says whether it has the format. */
function formatRuns(p: Paragraph, f: FindFormat, styles: StyleSheet): FormatRun[] {
  const runs: FormatRun[] = [];
  let at = 0;
  for (const inl of p.inlines) {
    const len = inlineLength(inl);
    if (!len) continue;
    const ok = runMatches(styles.run(rPrOf(inl), p.pPr), f);
    const last = runs[runs.length - 1];
    if (last && last.ok === ok && last.end === at) last.end = at + len;
    else runs.push({ start: at, end: at + len, ok });
    at += len;
  }
  return runs;
}

function styleMatches(p: Paragraph, f: FindFormat, styles: StyleSheet): boolean {
  return !f.style || (styles.paragraphStyleId(p.pPr) ?? 'Normal') === f.style;
}

/** Every stretch of the paragraph that has the format, for a search with no text. */
export function formattedSpans(
  p: Paragraph,
  f: FindFormat,
  styles: StyleSheet
): { start: number; end: number }[] {
  if (!styleMatches(p, f, styles)) return [];
  const runs = formatRuns(p, f, styles).filter(r => r.ok);
  return runs.map(({ start, end }) => ({ start, end }));
}

/** Keeps the hits of a text search whose every character has the format. */
export function filterByFormat<T extends { start: number; end: number }>(
  p: Paragraph,
  hits: T[],
  f: FindFormat,
  styles: StyleSheet
): T[] {
  if (!hits.length || !styleMatches(p, f, styles)) return [];
  const runs = formatRuns(p, f, styles);
  return hits.filter(h =>
    runs.every(r => r.ok || r.end <= h.start || r.start >= h.end)
  );
}
