import type { PageStyles } from '@contract-core/pdf-library/models/content-page-styles.model';
import type { StyledSpan } from '@contract-core/pdf-library/models/content-styled-span.model';
import type { BackgroundRenderer, BackgroundRequest, RenderedPage } from './pdf-docx-background';
import { planGraphics, type GraphicsPlan } from './pdf-docx-graphics';
import { withDrawnBullets } from './pdf-docx-drawn-bullets';
import { withDisplacedLetters } from './pdf-docx-displaced';
import { withoutHiddenTextPictures } from './pdf-docx-hidden';
import { ARABIC_CLUSTER, drawingOrderFonts, NO_FONTS, withClustersInOrder } from './pdf-docx-glyph-order';
import { misnamedLigatures, withLigaturesSpelled } from './pdf-docx-ligatures';
import { withVisualArabicInOrder } from './pdf-docx-visual-arabic';
import { shadeBoxOf, type ShadeBox } from './pdf-docx-shading';
import { withWatermarks } from './pdf-docx-rotated';
import { groupTextLines, inReadingOrder, joinSideBearings, standardArabic } from '../pdf-editor/pdf-text-edit';
import { type PageTextItem } from '../pdf-editor/models/text-edit-page-text-item.model';
import { PdfImportFailure } from '../pdf-editor/enums/pdf-import-failure.enum';
import { PdfImportError } from '../pdf-editor/pdf-import-error';
import { nextTask } from '../word/core/utils/schedule.util';
import {
  CONVERT_YIELD_EVERY_HUGE,
  CONVERT_YIELD_EVERY_NORMAL,
  HUGE_DOC_PAGES,
} from '../shared/doc-scale.constants';
import { CONVERT_TEXT_PAGE_BATCH, MAX_CONVERT_PAGES } from './constants';
import { WordConvertStage } from './enums/word-convert-stage.enum';
import type { WordConvertProgress } from './types/word-convert-progress.types';
import type {
  DocxFontClass,
  DocxLineStop,
  DocxPicture,
  DocxRotatedText,
  DocxRun,
  DocxRunLook,
  DocxSourceLine,
  DocxSourcePage,
} from './pdf-docx.types';

export { drawingOrderFonts } from './pdf-docx-glyph-order';

/** At most this many pages are kept whole as a picture behind their text; the rest keep their shapes and lines, and the text still converts. */
export const MAX_BACKGROUND_PAGES = 40;
/**
 * At most this many pages have areas cut out as pictures (a logo, a card, a badge). Such pictures are
 * small beside a whole page, and a page of cards past the limit would lose its cards and let its text drift.
 */
export const MAX_CROPPED_PAGES = 150;
/** Pages above this many are not read for colours and fonts either. */
export const MAX_STYLED_PAGES = 300;
const PHOTO_SHARE = 0.25;
/** Neighbours that run the other way (a number or Latin word in Arabic text) may sit this many font sizes apart on one line. */
const MIXED_DIRECTION_GAP = 3;
const MIN_MARK = 2;
/** A gap this share of a font size between two items is a word space; the PDF's own spaces can be narrower than the font's. */
const WORD_GAP_SHARE = 0.15;
/** A gap of this many font sizes between two pieces of a line is remembered: a table's column may start there. */
const STOP_GAP = 0.3;
const SIZE_MISMATCH = 2;

const ARABIC_LETTER = /[\u0600-\u06ff\u0750-\u077f]/g;
const LATIN_LETTER = /[A-Za-z]/g;
const PLACEHOLDER = /\/\*.*?\*\//g;

/** The direction a line's own letters call for: Arabic letters against Latin ones, template placeholders left out. */
export function scriptDirection(text: string, reported: 'ltr' | 'rtl'): 'ltr' | 'rtl' {
  const plain = text.replace(PLACEHOLDER, ' ');
  const arabic = (plain.match(ARABIC_LETTER) ?? []).length;
  const latin = (plain.match(LATIN_LETTER) ?? []).length;
  if (!arabic && !latin) return reported;
  return arabic >= latin ? 'rtl' : 'ltr';
}

const BRACKET = /[()[\]{}]/g;
const MIRRORED: Readonly<Record<string, string>> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{' };

/**
 * A right-to-left line read from glyphs left to right carries each bracket as the shape it is drawn
 * with, the mirror of the character Word expects: "(أ)" arrives as ")أ(", opening with a closing bracket.
 */
function bracketsMirrored(text: string): boolean {
  const first = text.match(BRACKET)?.[0];
  return first === ')' || first === ']' || first === '}';
}

const mirrorBrackets = (text: string): string => text.replace(BRACKET, c => MIRRORED[c]);

const GUILLEMET = /[«»]/g;

/**
 * Whether a right-to-left line carries its guillemets as the characters a browser drew mirrored: its
 * first quote reads "»". Word does not mirror guillemets, so it would show them backwards.
 */
const quotesMirrored = (text: string): boolean => text.match(GUILLEMET)?.[0] === '»';

const swapQuotes = (text: string): string => text.replace(GUILLEMET, c => (c === '«' ? '»' : '«'));

/** A line of nothing but Arabic vowel marks: marks the PDF drew apart from their letters, which Word shows on dotted circles. */
const ONLY_MARKS = /^[ً-ْٰـ\s]+$/;

const SPACED_LETTERS = /(?<![ء-ي])[ء-ي](?: [ء-ي](?![ء-ي])){2,}/g;

/**
 * A word set with letter spacing arrives as single letters with gaps wide enough to read as spaces
 * ("م ح ر ر"). Three or more lone Arabic letters in a row are one word: Arabic has no such run of
 * one-letter words.
 */
const joinSpacedLetters = (text: string): string => text.replace(SPACED_LETTERS, word => word.replace(/ /g, ''));

const NON_JOINING_END = /[اأإآدذرزوةؤ]$/;
const ARABIC_START = /^[\u0621-\u064A]/;

/** A gap after ا د ذ ر ز و ة is the letter's side bearing, not a word space, while it stays under half an em. */
function sideBearing(before: string, next: string, gap: number, size: number): boolean {
  return NON_JOINING_END.test(before) && ARABIC_START.test(next) && gap < size * 0.45;
}

function fontClassOf(family: string): DocxFontClass {
  if (/mono/i.test(family)) return 'mono';
  if (/serif/i.test(family) && !/sans/i.test(family)) return 'serif';
  return 'sans';
}

/** The look of the span that covers most of the item, or null when no span lies under it. */
function lookOf(item: PageTextItem, spans: readonly StyledSpan[]): DocxRunLook | null {
  const centre = item.y + item.height / 2;
  let best: StyledSpan | null = null;
  let bestScore = 0;
  for (const span of spans) {
    const box = span.box;
    if (centre < box.y - 1 || centre > box.y + box.height + 1) continue;
    const overlap = Math.min(item.x + item.width, box.x + box.width) - Math.max(item.x, box.x);
    if (overlap <= 0) continue;
    // Text several times larger or smaller did not draw this item: a watermark behind a small label would lend it its faint colour.
    if (span.size > item.size * SIZE_MISMATCH || span.size * SIZE_MISMATCH < item.size) continue;
    // A turned watermark's box spans half the page and overlaps text of other sizes: the span of the
    // item's own size, and the tightest box among those, is the one that drew it.
    const sameSize = Math.abs(span.size - item.size) <= Math.max(0.5, item.size * 0.1);
    const score = (overlap / Math.max(item.width, 1)) * (sameSize ? 4 : 1) - box.width * box.height * 1e-9;
    if (score > bestScore) {
      bestScore = score;
      best = span;
    }
  }
  if (!best) return null;
  return {
    bold: best.look.bold,
    italic: best.look.italic,
    underline: best.underline,
    color: best.color,
    font: best.look.family || undefined,
    fontClass: best.look.fontClass,
  };
}

const sameLook = (a: DocxRunLook, b: DocxRunLook): boolean =>
  !!a.bold === !!b.bold &&
  !!a.italic === !!b.italic &&
  !!a.underline === !!b.underline &&
  (a.color ?? null) === (b.color ?? null) &&
  (a.font ?? '') === (b.font ?? '') &&
  (a.fontClass ?? '') === (b.fontClass ?? '') &&
  (a.shade ?? '') === (b.shade ?? '');

const squash = (text: string): string => text.replace(/\s+/g, '');

/**
 * The page's lines with their looks: pdf.js runs grouped into lines, each run given the colour,
 * weight, slant and underline of the content-stream text under it. A line whose runs do not spell
 * the line's text keeps one look for the whole line.
 */
export function styledLines(
  sourceItems: readonly PageTextItem[],
  spans: readonly StyledSpan[],
  drawingOrder: ReadonlySet<string> = NO_FONTS,
  fills: readonly ShadeBox[] = []
): DocxSourceLine[] {
  // A font that wrote its glyphs in drawing order is already set right by pdf.js's reversal; turning
  // its glyphs round again would spell every "ال" near a lam-alef as "لا".
  const clusters = spans
    .filter(span => !drawingOrder.has(span.look.family))
    .flatMap(span => span.clusters ?? [])
    .map(c => ({ box: c.box, text: standardArabic(c.text) }))
    .filter(c => ARABIC_CLUSTER.test(c.text));
  const inOrder = withVisualArabicInOrder(sourceItems);
  // A mark drawn with no size (a list's own bullet, set a hair wide and tall beside the drawn one) is not text of the page.
  const items = withDisplacedLetters(clusters.length ? inOrder.map(item => withClustersInOrder(item, clusters)) : inOrder).filter(
    item => item.width >= MIN_MARK || item.height >= MIN_MARK
  );
  const lines = groupTextLines(items, MIXED_DIRECTION_GAP, WORD_GAP_SHARE, true);
  const LINE_BAND = 8;
  const lineBands = new Map<number, number[]>();
  const spanBands = new Map<number, StyledSpan[]>();
  const addBand = <T>(bands: Map<number, T[]>, key: number, value: T): void => {
    const list = bands.get(key);
    if (list) list.push(value);
    else bands.set(key, [value]);
  };
  lines.forEach((line, index) => {
    const first = Math.floor((line.y - 0.5) / LINE_BAND);
    const last = Math.min(Math.floor((line.y + line.height + 0.5) / LINE_BAND), first + 200);
    for (let band = first; band <= last; band++) addBand(lineBands, band, index);
  });
  for (const span of spans) {
    const first = Math.floor(span.box.y / LINE_BAND);
    const last = Math.min(Math.floor((span.box.y + span.box.height) / LINE_BAND), first + 200);
    for (let band = first; band <= last; band++) addBand(spanBands, band, span);
  }
  const nearSpans = (item: PageTextItem): readonly StyledSpan[] => {
    const first = Math.floor((item.y - 1) / LINE_BAND);
    const last = Math.floor((item.y + item.height + 1) / LINE_BAND);
    if (first === last) return spanBands.get(first) ?? [];
    const out: StyledSpan[] = [];
    for (let band = first; band <= last; band++) {
      const list = spanBands.get(band);
      if (list) out.push(...list);
    }
    return out;
  };
  const usable = items.filter(item => item.text.trim() && item.width > 0 && item.height > 0);
  const owned = lines.map(() => [] as PageTextItem[]);
  for (const item of usable) {
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    let best = -1;
    let area = Infinity;
    for (const index of lineBands.get(Math.floor(cy / LINE_BAND)) ?? []) {
      const line = lines[index];
      const inside =
        cx >= line.x - 0.5 &&
        cx <= line.x + line.width + 0.5 &&
        cy >= line.y - 0.5 &&
        cy <= line.y + line.height + 0.5;
      if (inside && line.width * line.height < area) {
        area = line.width * line.height;
        best = index;
      }
    }
    if (best >= 0) owned[best].push(item);
  }

  return lines.map((line, index): DocxSourceLine => {
    const dir = scriptDirection(line.text, line.dir);
    const flip = dir === 'rtl' && bracketsMirrored(line.text);
    const quotes = dir === 'rtl' && quotesMirrored(line.text);
    const readable = (text: string): string => {
      const brackets = flip ? mirrorBrackets(text) : text;
      return quotes ? swapQuotes(brackets) : brackets;
    };
    const base: DocxSourceLine = {
      text: joinSpacedLetters(readable(line.text)),
      x: line.x,
      y: line.y,
      width: line.width,
      height: line.height,
      size: line.size,
      dir,
      fontClass: fontClassOf(line.family),
    };
    const members = owned[index];
    if (!members.length) return base;
    const rtl = line.dir === 'rtl';
    const ordered = inReadingOrder(members, rtl);
    const lineSpans = spans.length ? nearSpans({ y: line.y, height: line.height, x: line.x, width: line.width, text: '', size: line.size, family: '', dir }) : [];
    const runs: DocxRun[] = [];
    const stops: DocxLineStop[] = [];
    let seen = 0;
    let previous: PageTextItem | null = null;
      let shadedBefore = false;
      for (const item of ordered) {
        let text = standardArabic(readable(item.text));
        const plain = lineSpans.length ? lookOf(item, lineSpans) ?? { fontClass: fontClassOf(item.family) } : { fontClass: fontClassOf(item.family) };
        const shadeAt = fills.length ? shadeBoxOf(item, fills) : -1;
        const look = shadeAt >= 0 ? { ...plain, shade: fills[shadeAt].fill } : plain;
        if (previous) {
        const gap = rtl ? previous.x - (item.x + item.width) : item.x - (previous.x + previous.width);
        if (gap > item.size * STOP_GAP)
          stops.push(
            rtl
              ? { from: item.x + item.width, x: previous.x, at: seen }
              : { from: previous.x + previous.width, x: item.x, at: seen }
          );
        const before = runs[runs.length - 1];
        if (gap > item.size * 0.2 && !sideBearing(before.text, text, gap, item.size) && !before.text.endsWith(' ') && !text.startsWith(' ')) {
            // The gap lies outside the boxes of both pieces, so its space goes to whichever of them is not shaded.
            if (!shadedBefore) runs[runs.length - 1] = { ...before, text: `${before.text} ` };
            else if (shadeAt < 0) text = ` ${text}`;
            else
              runs.push({ ...before, shade: undefined,
                text: ' ',
                x: item.x + item.width,
                width: 0,
                left: undefined,
                right: undefined,
              });
          }
        }
        shadedBefore = shadeAt >= 0;
        const last = runs[runs.length - 1];
      if (last && sameLook(last, look) && Math.abs(last.size - item.size) < 0.25) {
        runs[runs.length - 1] = {
          ...last,
          text: last.text + text,
          width: last.width + item.width,
          left: Math.min(last.left ?? last.x, item.x),
          right: Math.max(last.right ?? last.x + last.width, item.x + item.width),
        };
      } else {
        runs.push({ ...look, text, x: item.x, width: item.width, size: item.size, left: item.x, right: item.x + item.width });
      }
      seen += squash(joinSpacedLetters(text)).length;
      previous = item;
    }
    runs.forEach((run, at) => {
      runs[at] = { ...run, text: joinSpacedLetters(run.text) };
    });
    const joined = joinSideBearings(runs.map(run => run.text).join(''));
    let at = 0;
    for (let index = 0; index < runs.length; index++) {
      let next = '';
      for (const ch of runs[index].text) {
        if (joined[at] === ch) {
          next += ch;
          at++;
        }
      }
      runs[index] = { ...runs[index], text: next };
    }
    const spelled = squash(runs.map(run => run.text).join(''));
    const dominant = [...runs].sort((a, b) => b.width - a.width)[0];
    const lineLook: DocxRunLook = {
      bold: dominant.bold,
      italic: dominant.italic,
      underline: dominant.underline,
      color: dominant.color,
      font: dominant.font,
      fontClass: dominant.fontClass ?? base.fontClass,
    };
    if (spelled !== squash(base.text)) return { ...base, text: joined, ...lineLook };
    return { ...base, text: joined, ...lineLook, runs: runs.filter(run => run.text).length > 1 ? runs.filter(run => run.text) : undefined, ...(stops.length ? { stops } : {}) };
  }).filter(line => !ONLY_MARKS.test(line.text));
}

/** The filled boxes of a page without an outline: the ones that can be the shading behind a piece of text. */
function fillsOf(styles: PageStyles | undefined): ShadeBox[] {
  return (styles?.shapes ?? []).filter(shape => shape.fill && shape.fill.toLowerCase() !== 'ffffff' && !shape.stroke && !shape.line).map(shape => ({ ...shape.box, fill: shape.fill as string }));
}

const sameBox = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/** Rotated text with the colour and weight of the content-stream text that spells it inside its box. */
function withSpanLook(run: DocxRotatedText, spans: readonly StyledSpan[]): DocxRotatedText {
  const wanted = squash(run.text);
  if (!wanted) return run;
  const inside = spans.filter(
    span =>
      span.box.x + span.box.width / 2 >= run.x - 1 &&
      span.box.x + span.box.width / 2 <= run.x + run.width + 1 &&
      span.box.y + span.box.height / 2 >= run.y - 1 &&
      span.box.y + span.box.height / 2 <= run.y + run.height + 1 &&
      wanted.includes(squash(span.text))
  );
  const span = inside[0];
  if (!span) return run;
  return { ...run, color: span.color ?? undefined, bold: span.look.bold || undefined, font: span.look.family || undefined, fontClass: span.look.fontClass };
}

export interface WordPagesSource {
  /** The bytes of the PDF on screen. */
  readonly bytes: Uint8Array;
  readonly pageCount: number;
  pageSize(page: number): { width: number; height: number } | null;
  /** The text runs pdf.js finds on a page, in shown-page points. */
  pageItems(page: number): Promise<PageTextItem[]>;
  /** The text of a page that is turned off the horizontal. */
  pageRotated?(page: number): Promise<DocxRotatedText[]>;
}

export interface WordPagesOptions {
  readonly maxBackgroundPages?: number;
  readonly maxStyledPages?: number;
  readonly renderer?: BackgroundRenderer;
  readonly onProgress?: WordConvertProgress;
}

interface EnginePage {
  readonly styles: PageStyles;
}

/**
 * The pages of a PDF for the Word copy: lines with colours, weights, slants and underlines, and,
 * for a document of up to `maxBackgroundPages` pages, a picture of each page's graphics (the page
 * without its text, underlines included) to sit behind the text. The PDF is read page by page with
 * the engine in `pdf-library`; a file the engine cannot read converts as plain text.
 */
export async function wordPagesFromPdf(
  source: WordPagesSource,
  options: WordPagesOptions = {}
): Promise<DocxSourcePage[]> {
  if (source.pageCount > MAX_CONVERT_PAGES) throw new PdfImportError(PdfImportFailure.TooLarge);
  const maxBackground = options.maxBackgroundPages ?? MAX_BACKGROUND_PAGES;
  const maxCropped = options.maxBackgroundPages ?? MAX_CROPPED_PAGES;
  const maxStyled = options.maxStyledPages ?? MAX_STYLED_PAGES;
  const styled = source.pageCount <= maxStyled;
  const withBackground = styled && maxBackground > 0;
  const yieldMask =
    source.pageCount >= HUGE_DOC_PAGES ? CONVERT_YIELD_EVERY_HUGE : CONVERT_YIELD_EVERY_NORMAL;

  const read: (EnginePage | null)[] = [];
  /** Pages whose text could not be taken out: drawn, they would show their text in every picture cut from them. */
  const unstripped = new Set<number>();
  /**
   * The document without its text and without the shapes each page's plan draws itself, for the
   * pictures to be cut from. It is made once the pages are planned: which rules belong to a table
   * is only known then.
   */
  let strip: ((drops: readonly (readonly (readonly [number, number])[])[]) => Promise<Uint8Array | null>) | null = null;
  if (styled) {
    try {
      const { PdfDocument, SaveMode } = await import('@contract-core/pdf-library');
      const { readPageStyles } = await import('@contract-core/pdf-library/content/page-styles');
      const { stripPageText } = await import('@contract-core/pdf-library/content/strip-text');
      const { printedAnnotationBoxes, withAnnotationPictures } = await import('./pdf-docx-annotations');
      const doc = await PdfDocument.load(source.bytes);
      read.length = source.pageCount;
      for (let start = 0; start < source.pageCount; start += CONVERT_TEXT_PAGE_BATCH) {
        const end = Math.min(start + CONVERT_TEXT_PAGE_BATCH, source.pageCount);
        await Promise.all(
          Array.from({ length: end - start }, (_, offset) => start + offset).map(async index => {
            try {
              const page = doc.getPage(index);
              const styles = withAnnotationPictures(
                withoutHiddenTextPictures(readPageStyles(page)),
                printedAnnotationBoxes(page)
              );
              read[index] = { styles };
            } catch {
              read[index] = null;
            }
          })
        );
      }
      if (withBackground && read.some(entry => entry?.styles.graphics))
        strip = drops => {
          read.forEach((entry, index) => {
            if (!entry) return;
            try {
              stripPageText(doc.getPage(index), {
                drop: [...entry.styles.underlineRanges, ...(drops[index] ?? [])],
              });
            } catch {
              unstripped.add(index);
            }
          });
          // The stripped copy is only rendered for its pictures and never reaches the user, so the signatures it breaks do not matter.
          return doc.save({ mode: SaveMode.Full, allowBreakingSignatures: true }).catch(() => null);
    };
    } catch {
      read.length = 0;
    }
  }

  const pages: DocxSourcePage[] = [];
  const plans: GraphicsPlan[] = [];
  let pictured = 0;
  let cropped = 0;
  const drawingOrder = drawingOrderFonts(read.map(entry => entry?.styles));
  const ligatures = await misnamedLigatures(read.map(entry => entry?.styles.spans));
  for (let start = 0; start < source.pageCount; start += CONVERT_TEXT_PAGE_BATCH) {
    const end = Math.min(start + CONVERT_TEXT_PAGE_BATCH, source.pageCount);
    const batch = await Promise.all(
      Array.from({ length: end - start }, (_, offset) => start + offset).map(async index => ({
        index,
        items: await source.pageItems(index).catch(() => [] as PageTextItem[]),
        turned: (await source.pageRotated?.(index).catch(() => [] as DocxRotatedText[])) ?? [],
      }))
    );
    for (const { index, items, turned } of batch) {
    const size = source.pageSize(index) ?? { width: 0, height: 0 };
    const fills = fillsOf(read[index]?.styles);
    const styled = styledLines(withLigaturesSpelled(items, ligatures[index] ?? []), read[index]?.styles.spans ?? [], drawingOrder, fills);
    const shading = new Set(items.map(item => shadeBoxOf(item, fills)).filter(at => at >= 0).map(at => fills[at]));
    const styles = read[index]?.styles;
    const graphics = withBackground && styles ? planGraphics(styles, size, styled) : null;
    const drawn = withDrawnBullets(styled, graphics?.crops ?? []);
    const lines = drawn.lines;
    const planned = graphics && {
      ...graphics,
      crops: drawn.crops,
      shapes: graphics.shapes.filter(shape => ![...shading].some(box => sameBox(box, shape))),
    };
    const wantsPicture = !!planned && (planned.whole || planned.crops.length > 0);
    const plan: GraphicsPlan | null =
      planned && wantsPicture && (planned.whole ? pictured >= maxBackground : cropped >= maxCropped) ? { whole: false, crops: [], shapes: planned.shapes } : planned;
    if (wantsPicture && plan === planned) {
      if (planned?.whole) pictured++;
      else cropped++;
    }
    plans.push(plan ?? { whole: false, crops: [], shapes: [] });
    const rotated = turned.map(run => withSpanLook(run, read[index]?.styles.spans ?? []));
    pages.push({
      width: size.width,
      height: size.height,
      lines,
      shapes: plan?.shapes.length ? plan.shapes : undefined,
      rotated: rotated.length ? rotated : undefined,
    });
    options.onProgress?.(WordConvertStage.Pages, index + 1, source.pageCount);
    if ((index & yieldMask) === yieldMask) await nextTask();
    }
  }

  const marked = withWatermarks(pages.map(page => page.rotated ?? []));
  pages.forEach((page, index) => {
    if (page.rotated) pages[index] = { ...page, rotated: marked[index] };
  });

  const stripped = strip ? await strip(plans.map(plan => plan.drop ?? [])) : null;
  if (!stripped) return pages;
  const requests: BackgroundRequest[] = [];
  read.forEach((entry, pageIndex) => {
    const plan = plans[pageIndex];
    if (entry?.styles.graphics && !unstripped.has(pageIndex) && (plan.whole || plan.crops.length))
      requests.push({
        pageIndex,
        photographic: entry.styles.largestImage >= PHOTO_SHARE,
        background: plan.whole,
        crops: plan.crops,
      });
  });
  let backgrounds = new Map<number, RenderedPage>();
  try {
    const render = options.renderer ?? (await import('./pdf-docx-background')).renderBackgroundsWithPdfjs;
    backgrounds = await render(stripped, requests, done => options.onProgress?.(WordConvertStage.Pictures, done, requests.length));
  } catch {
    backgrounds = new Map();
  }
  return pages.map((page, index) => {
    const rendered = backgrounds.get(index);
    if (!rendered) return page;
    const pictures: DocxPicture[] = [];
    plans[index].crops.forEach((crop, at) => {
      const picture = rendered.crops[at];
      if (picture) pictures.push({ ...picture, x: crop.x, y: crop.y, width: crop.width, height: crop.height, behind: crop.behind });
    });
    return {
      ...page,
      background: rendered.background,
      pictures: pictures.length ? pictures : undefined,
    };
  });
}
