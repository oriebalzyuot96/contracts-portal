import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { TextRun } from './models/text-runs-text-run.model';
import { TextAlign } from './enums/text-align.enum';
import { TextDir } from './enums/text-dir.enum';
import { TextCase } from './enums/text-case.enum';
import { ListKind } from './enums/list-kind.enum';
import { ScriptPosition } from './enums/script-position.enum';
import { drawnParts, hasCharLook, scriptRise } from './pdf-char-look';
import { TEXT_FONTS, DEFAULT_TEXT_STYLE } from './constants/text-edit.constants';
import type { TextFontKey } from './types/text-edit-text-font-key.types';
import type { TextStyle } from './models/text-edit-text-style.model';
import type { TextBox } from './models/text-edit-text-box.model';
import type { PageTextItem } from './models/text-edit-page-text-item.model';
import type { PageTextLine } from './models/text-edit-page-text-line.model';
import type { MeasureText } from './types/text-edit-measure-text.types';
import type { TextLayout } from './models/text-edit-text-layout.model';
import type { MeasureRun } from './types/text-edit-measure-run.types';
import type { RunSegment } from './models/text-edit-run-segment.model';
import type { RunLine } from './models/text-edit-run-line.model';
import type { RunLayout } from './models/text-edit-run-layout.model';
import type { Piece } from './types/text-edit-piece.types';
import type { PlacedAtom } from './models/text-edit-placed-atom.model';
import type { FindOptions } from './models/text-edit-find-options.model';
export { ScriptPosition };
export { ListKind };
export { TextCase };
export { TextDir };
export { TextAlign };

const AVERAGE_GLYPH_WIDTH = 0.5;

/**
 * The width of a run of text: the one pdf.js measured, or, when the font gave it none (it reports
 * 0), an estimate from the number of letters, so the run still counts as text on its line.
 */
export function runWidth(measured: number, text: string, size: number): number {
  if (measured > 0) return measured;
  return [...text].length * size * AVERAGE_GLYPH_WIDTH;
}

const ARABIC = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;

/** The direction text reads in: right to left when its first strong letter is Arabic or Hebrew. */
export function textDirection(text: string, dir: TextDir = TextDir.Auto): 'ltr' | 'rtl' {
  if (dir !== 'auto') return dir;
  for (const char of text) {
    if (ARABIC.test(char)) return 'rtl';
    if (/[A-Za-zÀ-ɏ]/.test(char)) return 'ltr';
  }
  return 'ltr';
}

const ONLY_MARKS = /^\s*[\p{M}\u0000]+\s*$/u;

/**
 * The items of a line in reading order, each vowel mark drawn as an item of its own given back to the
 * letter under it. Sorted by position alone, a mark lands before or after its letter, and the space
 * pdf.js sometimes puts with it would split the word; that space goes after the letter instead.
 */
export function inReadingOrder<T extends PageTextItem>(items: readonly T[], rtl: boolean): T[] {
  const sorted = [...items].sort((a, b) => (rtl ? b.x - a.x : a.x - b.x));
  const letters = sorted.filter(item => !ONLY_MARKS.test(item.text));
  if (letters.length === sorted.length || !letters.length) return sorted;
  const marks = new Map<T, string>();
  const spaced = new Set<T>();
  const loose: T[] = [];
  for (const item of sorted) {
    if (!ONLY_MARKS.test(item.text)) continue;
    const centre = item.x + item.width / 2;
    const base = letters
      .filter(letter => centre >= letter.x - 0.5 && centre <= letter.x + letter.width + 0.5)
      .sort((m, n) => Math.abs(m.x + m.width / 2 - centre) - Math.abs(n.x + n.width / 2 - centre))[0];
    if (!base) {
      loose.push(item);
      continue;
    }
    marks.set(base, (marks.get(base) ?? '') + item.text.replace(/[\s\u0000]/g, ''));
    if (/\s/.test(item.text)) spaced.add(base);
  }
  const placed = letters.map(letter =>
    marks.has(letter) || spaced.has(letter)
      ? { ...letter, text: letter.text + (marks.get(letter) ?? '') + (spaced.has(letter) ? ' ' : '') }
      : letter
  );
  return [...placed, ...loose].sort((a, b) => (rtl ? b.x - a.x : a.x - b.x));
}

/**
 * Whether a line reads right to left: more of its letters are in right-to-left items than not. Counting
 * items would call "C( إلى" (two items each way, one of them a single letter) left to right.
 */
function readsRightToLeft(items: readonly PageTextItem[], lettersOnly = false): boolean {
  let rtl = 0;
  let ltr = 0;
  for (const item of items) {
    const letters = [...item.text.replace(/\s/g, '')].length;
    if (item.dir === 'rtl') rtl += letters;
    else ltr += letters;
  }
  if (!lettersOnly) return rtl > ltr;
  // Digits and signs take the direction of the words around them: a line of Arabic words and dates
  // has more digits than letters and still reads right to left.
  const latin = items.reduce((sum, item) => sum + (item.dir === 'rtl' ? 0 : (item.text.match(LATIN_LETTERS) ?? []).length), 0);
  return rtl > 0 || latin > 0 ? rtl >= latin : rtl > ltr;
}

const LATIN_LETTERS = /[A-Za-zÀ-ɏ]/g;

/**
 * Joins pdf.js text runs into lines: runs that share a line (their vertical centres within half a
 * line) and nearly touch (a gap under one and a half font sizes) become one line, read in their
 * direction. Lines come out top to bottom.
 */
const NON_JOINING_END = /[اأإآدذرزوةؤ]$/;
const ARABIC_START = /^[\u0621-\u064A]/;

/** A gap after ا د ذ ر ز و ة is the letter's side bearing, not a word space, while it stays under half an em. */
function sideBearing(before: string, next: string, gap: number, size: number): boolean {
  return NON_JOINING_END.test(before) && ARABIC_START.test(next) && gap < size * 0.45;
}

/** pdf.js turns the side bearing of ر د و ا into a space before a short ending such as ية or ة. A following word is left spaced. */
const SIDE_SUFFIX = /([اأإآدذرزوةؤ]) (يات|يال|ية|يه|يخ|ون|ين|ات|ها|هم|هن|كم|كن|نا|وا|ان|ة)(?![\u0621-\u064A])/g;

/** Drops a space pdf.js invented after ا د ذ ر ز و ة when the next piece is only the rest of the word. */
export function joinSideBearings(text: string): string {
  return text.replace(SIDE_SUFFIX, '$1$2');
}

export function groupTextLines(items: readonly PageTextItem[], mixedGap = 1.5, wordGapShare = 0.2, lettersOnly = false): PageTextLine[] {
  const usable = items.filter(item => item.text.trim() && item.width > 0 && item.height > 0);
  const sorted = [...usable].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2) || a.x - b.x);
  const lines: { items: PageTextItem[]; x: number; y: number; right: number; bottom: number }[] =
    [];
  const reach = (item: PageTextItem, candidate: { items: PageTextItem[] }) =>
    item.size * (item.dir !== candidate.items[candidate.items.length - 1].dir ? mixedGap : 1.5);
  type Row = (typeof lines)[number];
  /** Each centre inside the other's height: a tall number beside a title and the badges under it holds neither as its row. */
  const sameRow = (top: number, bottom: number, row: Row) => {
    const middle = (top + bottom) / 2;
    const rowMiddle = (row.y + row.bottom) / 2;
    return middle > row.y && middle < row.bottom && rowMiddle > top && rowMiddle < bottom;
  };
  const gapTo = (left: number, right: number, row: Row) => Math.max(left - row.right, row.x - right);
  for (const item of sorted) {
    // The nearest line, not the first in reach: a lower badge letter opened a line of its own, and the
    // next letter of a word beside it would join the badge and cut the word in two.
    let line: Row | undefined;
    let nearest = Infinity;
    for (const candidate of lines) {
      if (!sameRow(item.y, item.y + item.height, candidate)) continue;
      const gap = gapTo(item.x, item.x + item.width, candidate);
      if (gap < reach(item, candidate) && gap < nearest) {
        nearest = gap;
        line = candidate;
      }
    }
    if (line) {
      line.items.push(item);
      line.x = Math.min(line.x, item.x);
      line.y = Math.min(line.y, item.y);
      line.right = Math.max(line.right, item.x + item.width);
      line.bottom = Math.max(line.bottom, item.y + item.height);
    } else {
      lines.push({
        items: [item],
        x: item.x,
        y: item.y,
        right: item.x + item.width,
        bottom: item.y + item.height,
      });
    }
  }
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i];
      const b = lines[j];
      const first = b.items[0];
      if (!sameRow(b.y, b.bottom, a) || gapTo(b.x, b.right, a) >= reach(first, a)) continue;
      a.items.push(...b.items);
      a.x = Math.min(a.x, b.x);
      a.y = Math.min(a.y, b.y);
      a.right = Math.max(a.right, b.right);
      a.bottom = Math.max(a.bottom, b.bottom);
      lines.splice(j, 1);
      j = i;
    }
  }
  return lines
    .map(line => {
      const rtl = readsRightToLeft(line.items, lettersOnly);
      const ordered = inReadingOrder(line.items, rtl);
      let text = '';
      let previous: PageTextItem | null = null;
      for (const item of ordered) {
        if (previous) {
          const gap = rtl
            ? previous.x - (item.x + item.width)
            : item.x - (previous.x + previous.width);
          if (gap > item.size * wordGapShare && !sideBearing(text, item.text, gap, item.size) && !text.endsWith(' ') && !item.text.startsWith(' '))
            text += ' ';
        }
        text += item.text;
        previous = item;
      }
      const sizes = line.items.map(i => i.size).sort((a, b) => a - b);
      return {
        x: line.x,
        y: line.y,
        width: line.right - line.x,
        height: line.bottom - line.y,
        text: joinSideBearings(standardArabic(text).replace(/\s+/g, ' ').trim()),
        spaced: standardArabic(text).replace(/[^\S ]+/g, ' ').trim(),
        size: sizes[Math.floor(sizes.length / 2)],
        family: line.items[0].family,
        dir: (rtl ? 'rtl' : 'ltr') as 'ltr' | 'rtl',
      };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Whether bold runs cover most of the line's width on its row. */
export function lineIsBold(line: PdfRect, boldRuns: readonly PdfRect[]): boolean {
  if (line.width <= 0) return false;
  const centre = line.y + line.height / 2;
  let covered = 0;
  for (const run of boldRuns) {
    if (centre < run.y || centre > run.y + run.height) continue;
    covered += Math.max(
      0,
      Math.min(line.x + line.width, run.x + run.width) - Math.max(line.x, run.x)
    );
  }
  return covered >= line.width * 0.6;
}

/** The font key closest to what pdf.js guessed for a line. */
export function fontFor(family: string): TextFontKey {
  if (/mono/i.test(family)) return 'courier';
  if (/serif/i.test(family) && !/sans/i.test(family)) return 'times';
  return 'arial';
}

/** A box opened on a line of the page: its text and look, sitting where the line was, covering it. */
export function boxFromLine(
  id: string,
  page: number,
  line: PageTextLine,
  colors: { text: string; background: string },
  pageWidth: number
): TextBox {
  const pad = Math.max(1, line.size * 0.15);
  const cover = {
    x: line.x - pad,
    y: line.y - pad,
    width: line.width + pad * 2,
    height: line.height + pad * 2,
    color: colors.background,
  };
  const width = Math.min(pageWidth - line.x, Math.max(line.width + line.size * 2, 60));
  const x = line.dir === 'rtl' ? Math.max(0, line.x + line.width - width) : line.x;
  return {
    id,
    page,
    rect: { x, y: line.y, width, height: line.height },
    text: line.text,
    style: {
      ...DEFAULT_TEXT_STYLE,
      font: fontFor(line.family),
      bold: !!line.bold,
      size: Math.round(line.size * 2) / 2,
      color: colors.text,
      dir: line.dir === 'rtl' ? TextDir.Rtl : TextDir.Ltr,
      align: TextAlign.Start,
      lineHeight: 1,
    },
    cover,
    original: line.text,
    replaces: { x: line.x, y: line.y, width: line.width, height: line.height },
  };
}

/** A new empty box placed where the person clicked, kept on the page. */
export function newBox(
  id: string,
  page: number,
  at: { x: number; y: number },
  pageSize: { width: number; height: number },
  dir: 'ltr' | 'rtl'
): TextBox {
  const width = Math.min(220, pageSize.width - 8);
  const style = { ...DEFAULT_TEXT_STYLE, dir: 'auto' as TextDir };
  const height = style.size * style.lineHeight;
  const x = Math.max(4, Math.min(dir === 'rtl' ? at.x - width : at.x, pageSize.width - width - 4));
  const y = Math.max(4, Math.min(at.y - height / 2, pageSize.height - height - 4));
  return { id, page, rect: { x, y, width, height }, text: '', style, cover: null, original: null };
}

/** Room kept between a widened box and the page edge, in points. */
const WIDEN_MARGIN = 8;

/**
 * The box's rect widened (never narrowed) so one line `measured` points long fits, growing
 * towards the end of its reading direction and stopping short of the page edge.
 */
export function widenedRect(box: TextBox, measured: number, pageWidth: number): PdfRect {
  const size = box.style.size;
  const rtl = textDirection(box.text, box.style.dir) === TextDir.Rtl;
  const right = box.rect.x + box.rect.width;
  const room = rtl ? right - WIDEN_MARGIN : pageWidth - box.rect.x - WIDEN_MARGIN;
  const width = Math.max(box.rect.width, Math.min(room, measured + size));
  return { ...box.rect, width, x: rtl ? right - width : box.rect.x };
}

/**
 * Breaks the text into lines that fit `width`: at spaces, and inside a word only when the word is
 * wider than the box. Each paragraph's last line is marked, since justified text leaves it ragged.
 */
export function layoutText(
  text: string,
  width: number,
  style: Pick<TextStyle, 'size' | 'lineHeight' | 'paragraphSpacing'>,
  measure: MeasureText
): TextLayout {
  const lines: { text: string; width: number; last: boolean; top: number }[] = [];
  const lineBox = style.size * style.lineHeight;
  const gap = Math.max(0, style.paragraphSpacing ?? 0);
  let top = 0;
  const add = (line: { text: string; width: number; last: boolean }): void => {
    lines.push({ ...line, top });
    top += lineBox + (line.last ? gap : 0);
  };
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/(\s+)/).filter(part => part.length > 0);
    let line = '';
    const push = (last: boolean): void => {
      const trimmed = line.replace(/\s+$/, '');
      add({ text: trimmed, width: measure(trimmed), last });
      line = '';
    };
    for (const word of words) {
      if (/^\s+$/.test(word)) {
        if (line) line += word;
        continue;
      }
      const candidate = line + word;
      if (line && measure(candidate) > width) {
        push(false);
        line = word;
      } else {
        line = candidate;
      }
      while (measure(line) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut)) > width) cut--;
        add({ text: line.slice(0, cut), width: measure(line.slice(0, cut)), last: false });
        line = line.slice(cut);
      }
    }
    push(true);
  }
  // The space after the last paragraph does not count: nothing follows it in the box.
  return { lines, height: lines.length ? top - gap : lineBox };
}

/**
 * `layoutText` for text with runs: words are measured piece by piece in their own look, lines
 * break at spaces (inside a word only when it is wider than the box), and each line is as tall as
 * its largest text.
 */
export function layoutRuns(
  runs: readonly TextRun[],
  width: number,
  style: TextStyle,
  measure: MeasureRun
): RunLayout {
  const resolved = runs.map(run => ({
    text: run.text,
    style: run.style ? ({ ...style, ...run.style } as TextStyle) : style,
  }));
  const paragraphs: { pieces: Piece[]; edge: TextStyle }[] = [
    { pieces: [], edge: resolved[0]?.style ?? style },
  ];
  for (const run of resolved) {
    const parts = run.text.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) {
        const ended = paragraphs[paragraphs.length - 1];
        if (!ended.pieces.length) ended.edge = run.style;
        paragraphs.push({ pieces: [], edge: run.style });
      }
      if (part) paragraphs[paragraphs.length - 1].pieces.push({ text: part, style: run.style });
    });
  }
  const widthOf = (pieces: readonly Piece[]): number =>
    pieces.reduce((sum, p) => sum + measure(p.text, p.style), 0);
  const gap = Math.max(0, style.paragraphSpacing ?? 0);
  const lines: RunLine[] = [];
  let top = 0;
  const add = (pieces: Piece[], last: boolean, edge: TextStyle): void => {
    const trimmed = trimEnd(pieces);
    const size = trimmed.length
      ? Math.max(...trimmed.map(p => p.style.size))
      : pieces.length
        ? Math.max(...pieces.map(p => p.style.size))
        : edge.size;
    const segments = merge(trimmed).map(p => ({
      text: p.text,
      style: p.style,
      width: measure(p.text, p.style),
    }));
    const height = size * style.lineHeight;
    lines.push({
      segments,
      text: segments.map(s => s.text).join(''),
      width: segments.reduce((sum, s) => sum + s.width, 0),
      last,
      top,
      height,
      size,
    });
    top += height + (last ? gap : 0);
  };
  for (const paragraph of paragraphs) {
    let line: Piece[] = [];
    let lineWidth = 0;
    for (const token of tokenize(paragraph.pieces)) {
      const space = /^\s/.test(token[0].text);
      const tokenWidth = widthOf(token);
      if (space) {
        if (line.length) {
          line.push(...token);
          lineWidth += tokenWidth;
        }
        continue;
      }
      if (line.length && lineWidth + tokenWidth > width) {
        add(line, false, paragraph.edge);
        line = [];
        lineWidth = 0;
      }
      line.push(...token);
      lineWidth += tokenWidth;
      while (lineWidth > width && textLength(line) > 1) {
        const total = textLength(line);
        let cut = total - 1;
        while (cut > 1 && widthOf(cutPieces(line, cut)[0]) > width) cut--;
        const [head, tail] = cutPieces(line, cut);
        add(head, false, paragraph.edge);
        line = tail;
        lineWidth = widthOf(line);
      }
    }
    add(line, true, paragraph.edge);
  }
  return { lines, height: lines.length ? top - gap : style.size * style.lineHeight };
}

function textLength(pieces: readonly Piece[]): number {
  return pieces.reduce((sum, p) => sum + p.text.length, 0);
}

function cutPieces(pieces: readonly Piece[], at: number): [Piece[], Piece[]] {
  const head: Piece[] = [];
  const tail: Piece[] = [];
  let left = at;
  for (const piece of pieces) {
    if (left >= piece.text.length) head.push(piece);
    else if (left <= 0) tail.push(piece);
    else {
      head.push({ text: piece.text.slice(0, left), style: piece.style });
      tail.push({ text: piece.text.slice(left), style: piece.style });
    }
    left -= piece.text.length;
  }
  return [head, tail];
}

/** Words and spaces of a paragraph, each a list of pieces, since a word can change look midway. */
function tokenize(pieces: readonly Piece[]): Piece[][] {
  const tokens: Piece[][] = [];
  let current: Piece[] = [];
  let currentSpace: boolean | null = null;
  for (const piece of pieces) {
    for (const part of piece.text.split(/(\s+)/)) {
      if (!part) continue;
      const space = /^\s/.test(part);
      if (currentSpace !== null && space !== currentSpace) {
        tokens.push(current);
        current = [];
      }
      current.push({ text: part, style: piece.style });
      currentSpace = space;
    }
  }
  if (current.length) tokens.push(current);
  return tokens;
}

function trimEnd(pieces: readonly Piece[]): Piece[] {
  const out = [...pieces];
  while (out.length) {
    const last = out[out.length - 1];
    const text = last.text.replace(/\s+$/, '');
    if (text) {
      out[out.length - 1] = { text, style: last.style };
      break;
    }
    out.pop();
  }
  return out;
}

function merge(pieces: readonly Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last && last.style === piece.style)
      out[out.length - 1] = { text: last.text + piece.text, style: piece.style };
    else out.push(piece);
  }
  return out;
}
const STRONG_RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
const STRONG_LTR = /[A-Za-zÀ-ɏ0-9]/;

/**
 * The line's words and spaces in the order they show, left to right, by a simple bidi pass: words
 * read in the direction of their first strong letter, spaces between two words of one direction
 * take it (others the paragraph's), and runs of the other direction are turned around as a whole.
 * Words are never split between looks except where the runs split them.
 */
export function placeAtoms(
  segments: readonly RunSegment[],
  dir: 'ltr' | 'rtl',
  measure: MeasureRun
): PlacedAtom[] {
  const logical: { text: string; style: TextStyle; dir: 'ltr' | 'rtl' | null; space: boolean }[] =
    [];
  for (const segment of segments) {
    for (const part of segment.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s/.test(part)) {
        logical.push({ text: part, style: segment.style, dir: null, space: true });
        continue;
      }
      let chunk = '';
      let chunkDir: 'ltr' | 'rtl' | null = null;
      for (const char of part) {
        const charDir = STRONG_RTL.test(char) ? 'rtl' : STRONG_LTR.test(char) ? 'ltr' : null;
        if (charDir && chunkDir && charDir !== chunkDir) {
          logical.push({ text: chunk, style: segment.style, dir: chunkDir, space: false });
          chunk = '';
        }
        if (charDir) chunkDir = charDir;
        chunk += char;
      }
      logical.push({ text: chunk, style: segment.style, dir: chunkDir ?? null, space: false });
    }
  }
  const resolved = logical.map((atom, i) => {
    if (atom.dir) return { ...atom, dir: atom.dir };
    const before = logical
      .slice(0, i)
      .reverse()
      .find(a => a.dir)?.dir;
    const after = logical.slice(i + 1).find(a => a.dir)?.dir;
    return { ...atom, dir: before && before === after ? before : dir };
  });
  const groups: (typeof resolved)[] = [];
  for (const atom of resolved) {
    const group = groups[groups.length - 1];
    if (group && group[0].dir === atom.dir) group.push(atom);
    else groups.push([atom]);
  }
  const ordered = (dir === 'rtl' ? [...groups].reverse() : groups).flatMap(group =>
    group[0].dir === 'rtl' ? [...group].reverse() : group
  );
  return ordered.map(atom => ({
    text: atom.text,
    style: atom.style,
    dir: atom.dir,
    space: atom.space,
    width: measure(atom.text, atom.style),
  }));
}

/** The CSS font shorthand for a style, at `px` pixels. */
export function cssFont(style: TextStyle, px: number, appFamily: string): string {
  const family =
    TEXT_FONTS.find(font => font.key === style.font)?.family || appFamily || 'Arial, sans-serif';
  return `${style.italic ? 'italic ' : ''}${style.bold ? '700' : '400'} ${px}px ${family}`;
}

/** The box with its height set to fit its text. */
export function fitHeight(box: TextBox, measure: MeasureText, measureRun?: MeasureRun): TextBox {
  const layout =
    box.runs?.length && measureRun
      ? layoutRuns(box.runs, innerWidth(box), box.style, measureRun)
      : layoutText(box.text, innerWidth(box), box.style, measure);
  return { ...box, rect: { ...box.rect, height: layout.height } };
}

/** Whether the box changes the page: it has text, or it hides something. */
export function boxChangesPage(box: TextBox): boolean {
  if (box.kind && box.kind !== 'text') return true;
  return box.text.trim().length > 0 || box.cover !== null;
}

/** #rgb or #rrggbb as 0–1 channels; anything else is black. */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map(c => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return { r: 0, g: 0, b: 0 };
  const n = parseInt(full, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

/** rgba bytes as #rrggbb. */
export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map(v =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

/**
 * The page's colours around a line, read from the drawn page: the background from the pixels just
 * outside the line (the most common one), the text from the darkest pixel inside it.
 */
export function sampleColors(
  pixels: { data: Uint8ClampedArray; width: number; height: number },
  inside: { x: number; y: number; width: number; height: number }
): { text: string; background: string } {
  const at = (x: number, y: number): [number, number, number] | null => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= pixels.width || py >= pixels.height) return null;
    const i = (py * pixels.width + px) * 4;
    return [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]];
  };
  const counts = new Map<string, number>();
  const ring = 2;
  for (let x = inside.x - ring; x <= inside.x + inside.width + ring; x += 2) {
    for (const y of [inside.y - ring, inside.y + inside.height + ring]) {
      const c = at(x, y);
      if (c) counts.set(rgbToHex(...c), (counts.get(rgbToHex(...c)) ?? 0) + 1);
    }
  }
  const background = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '#ffffff';
  let darkest: [number, number, number] = [26, 26, 26];
  let lowest = Infinity;
  for (let y = inside.y; y < inside.y + inside.height; y += 1) {
    for (let x = inside.x; x < inside.x + inside.width; x += 1) {
      const c = at(x, y);
      if (!c) continue;
      const luma = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      if (luma < lowest) {
        lowest = luma;
        darkest = c;
      }
    }
  }
  return { text: rgbToHex(...darkest), background };
}

/**
 * Draws a text box as a PNG at `scale` pixels per point, through a canvas so Arabic letters join
 * and every style shows exactly as in the editor: font, colour, highlight, lines, alignment and
 * spacing. Transparent where there is no text, so the page shows through.
 */
export async function drawTextBox(
  box: TextBox,
  appFamily: string,
  scale = 3
): Promise<{ png: Uint8Array; height: number }> {
  if (box.runs?.length) return drawRunsBox(box, box.runs, appFamily, scale);
  if (hasCharLook(box.style)) return drawRunsBox(box, [{ text: box.text }], appFamily, scale);
  const { style } = box;
  if (document.fonts?.load)
    await document.fonts.load(cssFont(style, style.size, appFamily)).catch(() => undefined);
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('canvas unavailable');
  probe.font = cssFont(style, style.size, appFamily);
  setSpacing(probe, style.letterSpacing);
  const measure: MeasureText = text => probe.measureText(text).width;
  const layout = layoutText(box.text, innerWidth(box), style, measure);
  const height = Math.max(layout.height, style.size * style.lineHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(box.rect.width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(scale, scale);
  ctx.font = cssFont(style, style.size, appFamily);
  setSpacing(ctx, style.letterSpacing);
  ctx.textBaseline = 'alphabetic';
  const lineBox = style.size * style.lineHeight;
  const decorate = style.size / 14;
  const dirs = paragraphDirections(box.text, style.dir);
  let paragraph = 0;

  layout.lines.forEach(line => {
    const dir = dirs[paragraph] ?? 'ltr';
    if (line.last) paragraph += 1;
    ctx.direction = dir;
    const top = line.top;
    const baseline = top + (lineBox - style.size) / 2 + style.size * 0.8;
    const justify = style.align === 'justify' && !line.last && /\s/.test(line.text);
    const inner = innerWidth(box);
    // The indent sits on the side the paragraph starts from.
    const origin = dir === 'rtl' ? 0 : box.rect.width - inner;
    const lineWidth = justify ? inner : line.width;
    const toStart = justify || style.align === 'start';
    const toEnd = style.align === 'end';
    let left: number;
    if (toStart) left = origin + (dir === 'rtl' ? inner - lineWidth : 0);
    else if (toEnd) left = origin + (dir === 'rtl' ? 0 : inner - lineWidth);
    else left = origin + (inner - lineWidth) / 2;

    if (style.highlight && line.text) {
      ctx.fillStyle = style.highlight;
      ctx.fillRect(left, top, lineWidth, lineBox);
    }
    ctx.fillStyle = style.color;
    if (justify) {
      const words = line.text.split(/\s+/);
      const wordsWidth = words.reduce((sum, word) => sum + measure(word), 0);
      const gap = (inner - wordsWidth) / Math.max(1, words.length - 1);
      ctx.textAlign = 'left';
      let cursor = dir === 'rtl' ? origin + inner : origin;
      for (const word of words) {
        const w = measure(word);
        const x = dir === 'rtl' ? cursor - w : cursor;
        ctx.fillText(word, x, baseline);
        cursor = dir === 'rtl' ? cursor - w - gap : cursor + w + gap;
      }
    } else if (toStart || toEnd) {
      // Anchored on the paragraph's own edge, so lines line up exactly whatever their shaping.
      const rightEdge = (dir === 'rtl') === toStart;
      ctx.textAlign = rightEdge ? 'right' : 'left';
      ctx.fillText(line.text, rightEdge ? origin + inner : origin, baseline);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(line.text, origin + inner / 2, baseline);
    }
    if (line.text && (style.underline || style.strike)) {
      ctx.fillStyle = style.color;
      if (style.underline)
        ctx.fillRect(left, baseline + decorate * 1.5, lineWidth, Math.max(0.6, decorate));
      if (style.strike)
        ctx.fillRect(left, baseline - style.size * 0.3, lineWidth, Math.max(0.6, decorate));
    }
  });

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not draw the text');
  return { png: new Uint8Array(await blob.arrayBuffer()), height };
}

/** `drawTextBox` for a box with runs: each word in its own font, size, colour, highlight and lines. */
async function drawRunsBox(
  box: TextBox,
  runs: readonly TextRun[],
  appFamily: string,
  scale: number
): Promise<{ png: Uint8Array; height: number }> {
  const { style } = box;
  const looks = [
    style,
    ...runs.filter(run => run.style).map(run => ({ ...style, ...run.style }) as TextStyle),
  ];
  if (document.fonts?.load)
    await Promise.all(
      [...new Set(looks.map(look => cssFont(look, look.size, appFamily)))].map(font =>
        document.fonts.load(font).catch(() => undefined)
      )
    );
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('canvas unavailable');
  setSpacing(probe, style.letterSpacing);
  const fontOn = (ctx: CanvasRenderingContext2D, look: TextStyle, last: { font: string }): void => {
    const font = `${cssFont(look, look.size, appFamily)}|${look.letterSpacing}`;
    if (last.font !== font) {
      ctx.font = cssFont(look, look.size, appFamily);
      setSpacing(ctx, look.letterSpacing);
      last.font = font;
    }
  };
  const probeFont = { font: '' };
  const measure: MeasureRun = (text, look) =>
    drawnParts(text, look).reduce((sum, part) => {
      fontOn(probe, part.style, probeFont);
      return sum + probe.measureText(part.text).width;
    }, 0);
  const inner = innerWidth(box);
  const layout = layoutRuns(runs, inner, style, measure);
  const height = Math.max(layout.height, style.size * style.lineHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(box.rect.width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(scale, scale);
  setSpacing(ctx, style.letterSpacing);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const drawFont = { font: '' };
  const dirs = paragraphDirections(box.text, style.dir);
  let paragraph = 0;

  for (const line of layout.lines) {
    const dir = dirs[paragraph] ?? 'ltr';
    if (line.last) paragraph += 1;
    if (!line.text) continue;
    const atoms = placeAtoms(line.segments, dir, measure);
    const natural = atoms.reduce((sum, atom) => sum + atom.width, 0);
    const spaces = atoms.reduce((sum, atom) => sum + (atom.space ? atom.text.length : 0), 0);
    const justify = style.align === 'justify' && !line.last && spaces > 0;
    const extra = justify ? Math.max(0, inner - natural) / spaces : 0;
    const lineWidth = justify ? inner : natural;
    const origin = dir === 'rtl' ? 0 : box.rect.width - inner;
    let left: number;
    if (justify || style.align === 'start') left = origin + (dir === 'rtl' ? inner - lineWidth : 0);
    else if (style.align === 'end') left = origin + (dir === 'rtl' ? 0 : inner - lineWidth);
    else left = origin + (inner - lineWidth) / 2;
    const baseline = line.top + (line.height - line.size) / 2 + line.size * 0.8;
    let x = left;
    for (const atom of atoms) {
      const width = atom.width + (atom.space ? extra * atom.text.length : 0);
      const look = atom.style;
      if (look.highlight) {
        ctx.fillStyle = look.highlight;
        ctx.fillRect(x, line.top, width, line.height);
      }
      ctx.fillStyle = look.color;
      if (!atom.space) {
        ctx.direction = atom.dir;
        let partX = x;
        for (const part of drawnParts(atom.text, look)) {
          fontOn(ctx, part.style, drawFont);
          ctx.fillText(part.text, partX, baseline - scriptRise(look));
          partX += ctx.measureText(part.text).width;
        }
      }
      const decorate = look.size / 14;
      if (look.underline)
        ctx.fillRect(x, baseline + decorate * 1.5, width, Math.max(0.6, decorate));
      if (look.strike) ctx.fillRect(x, baseline - look.size * 0.3, width, Math.max(0.6, decorate));
      x += width;
    }
  }

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not draw the text');
  return { png: new Uint8Array(await blob.arrayBuffer()), height };
}

/** The width the text wraps in: the box less its indent, never under a quarter of the box. */
export function innerWidth(box: Pick<TextBox, 'rect' | 'style'>): number {
  return Math.max(box.rect.width / 4, box.rect.width - (box.style.indent ?? 0));
}

function setSpacing(ctx: CanvasRenderingContext2D, points: number): void {
  const withSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in withSpacing) withSpacing.letterSpacing = `${points}px`;
}

const BULLET = /^\s*[•◦▪‣-]\s+/;
const NUMBERED = /^\s*(\d+|[٠-٩]+)[.)]\s+/;

/** Which list the text is, judged by its paragraphs' starts; null when it is not a list. */
export function listKindOf(text: string): ListKind | null {
  const paragraphs = text.split('\n').filter(p => p.trim());
  if (!paragraphs.length) return null;
  if (paragraphs.every(p => BULLET.test(p))) return ListKind.Bullet;
  if (paragraphs.every(p => NUMBERED.test(p))) return ListKind.Number;
  return null;
}

/**
 * Turns the paragraphs into a list of `kind`, or back into plain paragraphs when they already are
 * one (as Word's list buttons toggle). The markers are written into the text, so what is typed is
 * what is drawn.
 */
export function toggleList(text: string, kind: ListKind): string {
  const current = listKindOf(text);
  const plain = text
    .split('\n')
    .map(p => p.replace(BULLET, '').replace(NUMBERED, ''))
    .join('\n');
  if (current === kind) return plain;
  let n = 0;
  return plain
    .split('\n')
    .map(p => {
      if (!p.trim()) return p;
      n += 1;
      return kind === 'bullet' ? `•  ${p}` : `${n}.  ${p}`;
    })
    .join('\n');
}

/** Word's Change Case: UPPER, lower, Title Case or Sentence case. Arabic letters have no case. */
export function changeCase(text: string, to: TextCase): string {
  switch (to) {
    case TextCase.Upper:
      return text.toUpperCase();
    case TextCase.Lower:
      return text.toLowerCase();
    case TextCase.Title:
      return text
        .toLowerCase()
        .replace(
          /(^|[\s(\["'-])(\p{L})/gu,
          (_, before: string, letter: string) => before + letter.toUpperCase()
        );
    case TextCase.Sentence:
      return text
        .toLowerCase()
        .replace(
          /(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu,
          (_, before: string, letter: string) => before + letter.toUpperCase()
        );
  }
}
/** A regular expression finding `query` literally, with Word's match case and whole word options. */
export function findPattern(query: string, options: FindOptions): RegExp | null {
  if (!query) return null;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = options.wholeWord ? `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])` : escaped;
  return new RegExp(body, options.matchCase ? 'gu' : 'giu');
}

/** How many times `query` appears in `text`. */
export function countMatches(text: string, query: string, options: FindOptions): number {
  const pattern = findPattern(query, options);
  return pattern ? (text.match(pattern) ?? []).length : 0;
}

/** `text` with every match of `query` replaced by `replacement` (taken literally). */
export function replaceAll(
  text: string,
  query: string,
  replacement: string,
  options: FindOptions
): string {
  const pattern = findPattern(query, options);
  return pattern ? text.replace(pattern, () => replacement) : text;
}

/**
 * The direction of each paragraph, as Word gives each its own: with "auto", a paragraph reads the
 * way its first strong letter does, and one with no letters follows the paragraph before it.
 */
export function paragraphDirections(text: string, dir: TextDir): ('ltr' | 'rtl')[] {
  if (dir !== 'auto') return text.split('\n').map(() => dir);
  const fallback = textDirection(text);
  let previous = fallback;
  return text.split('\n').map(paragraph => {
    const strong = /[A-Za-zÀ-ɏ֐-ࣿיִ-﷿ﹰ-ﻼ]/.test(paragraph);
    previous = strong ? textDirection(paragraph) : previous;
    return previous;
  });
}

/**
 * Text as standard Arabic letters. Many PDFs store Arabic as its shaped display forms (U+FB50 to
 * U+FEFF) or with Persian / Urdu letter variants; editing, searching and checking need the plain
 * letters, which the browser shapes again when it draws them.
 */
export function standardArabic(text: string): string {
  return text.normalize('NFKC').replace(/ھ/g, 'ه').replace(/[یې]/g, 'ي').replace(/ک/g, 'ك');
}
