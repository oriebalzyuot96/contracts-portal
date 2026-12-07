import type { DocxParagraphRun, DocxRun, DocxSourceLine, DocxSourcePage } from './pdf-docx.types';
import { mergeRuns, runsOfLine, trimRuns } from './pdf-docx-runs';
import { wordFontOf } from './pdf-docx-xml';

/** The width of a text in a font, in points; the converter measures with the canvas of the machine it runs on. */
export type TextWidth = (family: string, text: string, size: number, bold: boolean) => number;

/**
 * The fonts the Word editor has a metric twin for: the screen and the PDF it exports measure these
 * with the same glyph widths. Any other font is drawn with a stand-in in the exported PDF, so a
 * paragraph set in it breaks its lines differently there than on screen.
 */
const CANDIDATES_BY_CLASS: Readonly<Record<string, readonly string[]>> = {
  sans: ['Arial', 'Calibri'],
  serif: ['Times New Roman', 'Cambria'],
  mono: ['Courier New'],
};
const TWINNED = new Set(['arial', 'helvetica', 'times new roman', 'times', 'calibri', 'calibri light', 'cambria', 'courier new', 'courier']);
const PROBE = 'mmmmllllWWWW iiiiOOOO ممممللل';
const MIN_LINE = 8;
const MIN_WIDTH = 20;
const MAX_SAMPLES = 60;

interface MeasureContext {
  font: string;
  measureText(text: string): { width: number };
}

/** A width function over the browser canvas, or null where there is no canvas to measure with. */
export function canvasTextWidth(): TextWidth | null {
  try {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1)
        : typeof document !== 'undefined'
          ? document.createElement('canvas')
          : null;
    const context = canvas?.getContext('2d') as MeasureContext | null | undefined;
    if (!context) return null;
    const width: TextWidth = (family, text, size, bold) => {
      context.font = `${bold ? 'bold ' : ''}${size}px ${family}`;
      return context.measureText(text).width;
    };
    return width('serif', PROBE, 20, false) > 0 ? width : null;
  } catch {
    return null;
  }
}

const quoted = (family: string): string => `"${family.replace(/"/g, '')}"`;

/** Whether the machine has the font: its width differs from what the generic fallbacks give. */
export function isInstalled(family: string, width: TextWidth): boolean {
  const own = (fallback: string): number => width(`${quoted(family)}, ${fallback}`, PROBE, 40, false);
  return (
    Math.abs(own('monospace') - width('monospace', PROBE, 40, false)) > 0.01 ||
    Math.abs(own('serif') - width('serif', PROBE, 40, false)) > 0.01
  );
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

interface Sample {
  readonly text: string;
  readonly size: number;
  readonly bold: boolean;
  readonly width: number;
}

function samplesOf(pages: readonly DocxSourcePage[]): Map<string, Sample[]> {
  const out = new Map<string, Sample[]>();
  for (const page of pages)
    for (const line of page.lines) {
      const fonts = new Set((line.runs?.length ? line.runs : [line]).map(run => run.font));
      const font = [...fonts][0];
      const text = line.text.trim();
      if (fonts.size !== 1 || !font || text.length < MIN_LINE || line.width < MIN_WIDTH) continue;
      const list = out.get(font) ?? [];
      if (list.length < MAX_SAMPLES) list.push({ text, size: line.size, bold: !!line.bold, width: line.width });
      out.set(font, list);
    }
  return out;
}

/** Every font the pages' lines and runs name, with the class of the first text set in it. */
function fontClasses(pages: readonly DocxSourcePage[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const page of pages)
    for (const line of page.lines)
      for (const piece of [line, ...(line.runs ?? [])])
        if (piece.font && !out.has(piece.font)) out.set(piece.font, piece.fontClass ?? line.fontClass ?? 'sans');
  return out;
}

/**
 * For each PDF font without a metric twin, the twinned Word font whose widths come closest to the
 * PDF's among those of its class (the median ratio of its width to the width the PDF's lines have), so a paragraph breaks its
 * lines where the PDF broke them, on screen and in the exported PDF alike. A font with no line long
 * enough to measure gets the twinned font of its class.
 */
export function substituteFonts(pages: readonly DocxSourcePage[], width: TextWidth): Map<string, string> {
  const out = new Map<string, string>();
  const installed = new Map<string, boolean>();
  const has = (name: string): boolean => {
    if (!installed.has(name)) installed.set(name, isInstalled(name, width));
    return installed.get(name)!;
  };
  const samples = samplesOf(pages);
  for (const [font, fontClass] of fontClasses(pages)) {
    if (TWINNED.has(font.trim().toLowerCase())) continue;
    const lines = samples.get(font) ?? [];
    const available = (CANDIDATES_BY_CLASS[fontClass] ?? CANDIDATES_BY_CLASS['sans']).filter(has);
    if (!available.length) continue;
    if (!lines.length) {
      out.set(font, available[0]);
      continue;
    }
    let best = '';
    let bestScore = Infinity;
    for (const name of available) {
      const ratio = median(lines.map(s => width(quoted(name), s.text, s.size, s.bold) / s.width));
      const score = Math.abs(ratio - 1);
      if (score < bestScore) {
        best = name;
        bestScore = score;
      }
    }
    if (best) out.set(font, best);
  }
  return out;
}

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
/** A font whose letters would have to move further than this, in font sizes, is not close enough to be fitted by spacing. */
const MAX_LETTER_FIT = 0.03;
const MIN_LETTER_FIT = 0.001;

/**
 * For each PDF font, how far each letter must move from the next, in font sizes, for the Word font
 * that stands in for it to set a line as wide as the PDF had it. A stand-in a hundredth wider per
 * line pushes the last word of every full line onto a line of its own, and the page runs over.
 * Arabic is left out: spacing would pull its joined letters apart.
 */
export function letterFits(pages: readonly DocxSourcePage[], fonts: ReadonlyMap<string, string>, width: TextWidth): Map<string, number> {
  const out = new Map<string, number>();
  for (const [font, samples] of samplesOf(pages)) {
    const latin = samples.filter(sample => !ARABIC.test(sample.text) && sample.text.length > 1);
    if (!latin.length) continue;
    const name = quoted(fonts.get(font) ?? font);
    const fit = median(latin.map(s => (s.width - width(name, s.text, s.size, s.bold)) / ((s.text.length - 1) * s.size)));
    if (Math.abs(fit) >= MIN_LETTER_FIT && Math.abs(fit) <= MAX_LETTER_FIT) out.set(font, Math.round(fit * 10000) / 10000);
  }
  return out;
}

/** The pages with the substituted fonts, and the letter spacing that fits them, written into every line and run. */
export function withFonts(
  pages: readonly DocxSourcePage[],
  fonts: ReadonlyMap<string, string>,
  fits: ReadonlyMap<string, number> = new Map()
): DocxSourcePage[] {
  if (!fonts.size && !fits.size) return [...pages];
  const swap = <T extends { font?: string; text: string }>(item: T): T => {
    if (!item.font) return item;
    const fit = ARABIC.test(item.text) ? undefined : fits.get(item.font);
    if (!fonts.has(item.font) && fit === undefined) return item;
    return { ...item, font: fonts.get(item.font) ?? item.font, ...(fit === undefined ? {} : { letterFit: fit }) };
  };
  return pages.map(page => ({
    ...page,
    lines: page.lines.map((line): DocxSourceLine => ({ ...swap(line), runs: line.runs?.map((run): DocxRun => swap(run)) })),
    rotated: page.rotated?.map(run => (run.font && fonts.has(run.font) ? { ...run, font: fonts.get(run.font) } : run)),
  }));
}

const TWIPS = 20;
/** A line further than this from its PDF width, in font sizes a letter, is wide for another reason: justified, or set with gaps. */
const MAX_LINE_FIT = 0.008;
/** A line that opens with a list marker: the gap after the marker is part of its width, not of its text. */
const MARKED = /^(?:[•◦▪■●○·*–-]|\(?[0-9]{1,3}[.)]|\(?[A-Za-z][.)])\s/;
const GAPPED = /\s{2}|\t/;

/**
 * The pages with every line of one look given the letter spacing that sets it exactly as wide as
 * the PDF had it. A font's usual fit leaves some lines a few points short, and a line that short
 * takes a word more than the PDF's did. Word spaces letters in twentieths of a point, too coarse
 * for a whole line, so the first letters of a line get one twentieth more than the rest. A line
 * with Arabic is not spaced, which would pull its joined letters apart; it is measured instead.
 */
export function withLineFits(pages: readonly DocxSourcePage[], width: TextWidth): DocxSourcePage[] {
  return pages.map(page => ({ ...page, lines: page.lines.map(line => lineFitted(line, width)) }));
}

/**
 * A line with the width the Word font sets it in. Arabic has no metric twin: it is drawn with a
 * face of the machine, never the PDF's, so only measuring tells where the copy breaks the line.
 */
export interface MeasuredLine extends DocxSourceLine {
  /** How wide the Word font sets the line, in points. */
  readonly setWidth?: number;
  /** How wide it sets the line's first word and the space before it: what the line above must have no room for. */
  readonly setLead?: number;
}

/** The fallbacks the Word editor's layout measures every font with: letters the named font lacks are set in these there too. */
const layoutFamily = (family: string): string => `${quoted(family)}, Arial, "Segoe UI", "Noto Naskh Arabic", sans-serif`;

const TATWEEL = /\u0640/g;

/** The line's runs as the paragraph writes them. */
function writtenRuns(line: DocxSourceLine): DocxParagraphRun[] {
  return trimRuns(mergeRuns(runsOfLine(line).map(run => ({ ...run, text: run.text.replace(TATWEEL, '') }))));
}

const LAYOUT_PX_PER_INCH = 96;
const POINTS_PER_INCH = 72;

/**
 * Measured as the layout measures: word by word and space by space, at the pixel size the layout
 * sets the text in. A canvas does not scale its widths evenly with the size, and it sets the space
 * of a whole Arabic string in the face the letters fell back to, so a line measured in one piece
 * or in points comes out a few hundredths narrower or wider than the layout makes it.
 */
function withSetWidth(line: DocxSourceLine, textWidth: TextWidth): MeasuredLine {
  const width: TextWidth = (family, text, size, bold) =>
    (textWidth(family, text, (size * LAYOUT_PX_PER_INCH) / POINTS_PER_INCH, bold) * POINTS_PER_INCH) / LAYOUT_PX_PER_INCH;
  const runs = writtenRuns(line);
  let setWidth = 0;
  let setLead = 0;
  let inFirstWord = true;
  for (const run of runs) {
    const family = layoutFamily(wordFontOf(run) ?? 'Arial');
    for (const token of run.text.split(/(\s+)/)) {
      if (!token) continue;
      const wide = width(family, token, run.size, !!run.bold);
      setWidth += wide;
      if (!inFirstWord) continue;
      setLead += wide;
      if (/\s/.test(token)) inFirstWord = false;
    }
  }
  if (!runs.length || !(setWidth > 0)) return line;
  if (inFirstWord) setLead += width(layoutFamily(wordFontOf(runs[0]) ?? 'Arial'), ' ', runs[0].size, !!runs[0].bold);
  return { ...line, setWidth, setLead };
}

function lineFitted(line: DocxSourceLine, width: TextWidth): DocxSourceLine {
  const text = line.text.trim();
  if (ARABIC.test(text)) return withSetWidth(line, width);
  if (line.dir !== 'ltr' || !line.font || line.runs?.length || line.stops?.length || text.length < MIN_LINE || line.width < MIN_WIDTH) return line;
  if (MARKED.test(text) || GAPPED.test(text)) return line;
  const measured = width(quoted(line.font), text, line.size, !!line.bold);
  if (!(measured > 0)) return line;
  const unit = line.size * TWIPS;
  const total = (line.width - measured) * TWIPS;
  if (Math.abs(total / text.length) > MAX_LINE_FIT * unit) return line;
  const low = Math.floor(total / text.length);
  const more = Math.round(total - low * text.length);
  if (more <= 0 || more >= text.length) return { ...line, letterFit: (more > 0 ? low + 1 : low) / unit };
  const cut = line.text.length - line.text.trimStart().length + more;
  const share = more / text.length;
  const piece = (part: string, x: number, wide: number, twips: number): DocxRun => ({ text: part, x, width: wide, size: line.size, letterFit: twips / unit });
  return {
    ...line,
    letterFit: low / unit,
    runs: [
      piece(line.text.slice(0, cut), line.x, line.width * share, low + 1),
      piece(line.text.slice(cut), line.x + line.width * share, line.width * (1 - share), low),
    ],
  };
}
