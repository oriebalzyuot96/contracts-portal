import { isVisualOrder, toLogicalOrder } from '../read-aloud/read-aloud.util';

/** A text item of pdf.js `getTextContent`, with the fields reflowing needs. */
export interface ReaderTextItem {
  readonly str: string;
  readonly hasEOL?: boolean;
  /** pdf.js reverses the runs it takes for right-to-left. */
  readonly dir?: string;
  readonly transform: readonly number[];
  readonly height: number;
  readonly width?: number;
}

/** One drawn line of a page: its text in reading order and where it sits, in PDF points. */
export interface ReaderLine {
  readonly text: string;
  /** The baseline, growing upwards as in PDF space. */
  readonly y: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
}

export type ReaderBlockKind = 'paragraph' | 'heading' | 'item' | 'row' | 'figure' | 'scan';

/** A picture shown in the text: an image cut from the page, or a scanned page. */
export interface ReaderFigure {
  /** Where the component finds the picture's address. */
  readonly key: string;
  /** Its size on the PDF page, in points. */
  readonly width: number;
  readonly height: number;
  /** Set when text runs beside the picture on the page: it floats to that side. */
  readonly side?: 'left' | 'right' | null;
  readonly source: 'picture' | 'scan';
}

/** A paragraph, heading, list item, table row or picture rebuilt from a page. */
export interface ReaderBlock {
  readonly kind: ReaderBlockKind;
  readonly text: string;
  /** The number or bullet of a list item, as printed. */
  readonly marker?: string;
  /** The cells of a table row, in the order they are written. */
  readonly cells?: readonly string[];
  /** The share of the row's width each cell takes; the rows of one table share them. */
  readonly columns?: readonly number[];
  /** A label and its value ("Name: …"), set as a definition row. */
  readonly pair?: boolean;
  /** The row's cells are written right to left. */
  readonly rtl?: boolean;
  readonly figure?: ReaderFigure;
}

/** A gap between lines larger than this many typical line gaps starts a new paragraph. */
const PARAGRAPH_GAP = 1.4;
/** A line narrower than this share of the text block ends early, as a paragraph's last line does. */
const SHORT_LINE = 0.72;
/** A gap wider than this many line heights between two runs of a line, as between table cells, is a space. */
const CELL_GAP = 0.8;
/** A gap wider than this many line heights between two runs stored apart is a word space. */
const WORD_GAP = 0.18;
/** Text without a width is taken to be this many line heights wide per character. */
const CHAR_WIDTH = 0.5;
const HEADING_SIZE = 1.15;
const HEADING_MAX = 90;

const SENTENCE_END = /[.:!?؟؛;…]["'”’»)]*$/;
const SOFT_END = /[,،\-–—/(]$/;
const HYPHEN_END = /(\p{L})[-‐]$/u;
const LOWER_START = /^\p{Ll}/u;
const LIST_MARKER =
  /^(\(?(?:[0-9٠-٩۰-۹]{1,3}(?:[.][0-9٠-٩۰-۹]{1,3})*|[a-zA-Z]|[ivxlIVXL]{1,5}|[أ-ي])[.)\-–]|\([0-9٠-٩۰-۹a-zA-Zأ-ي]{1,3}\)|[0-9٠-٩۰-۹]{1,2}(?:\.[0-9٠-٩۰-۹]{1,2})+|[•●▪■◦‣∙·○◆►✓\-–—*])\s+(?=\S)/u;
const HEADING_WORD =
  /^(article|clause|section|chapter|part|schedule|appendix|annex|exhibit|preamble|recitals?|whereas|definitions|البند|بند|المادة|مادة|الفصل|الباب|الملحق|ملحق|تمهيد|مقدمة|التعريفات|الشروط|أطراف)(?=$|[\s:：\-–(])/iu;
const PAGE_NUMBER =
  /^[-–—\s|]*(?:(?:page|p\.|pg\.?|صفحة|الصفحة|ص)\s*)?#+(?:\s*(?:of|\/|من|-)\s*#+)?[-–—\s|]*$/iu;

const ODD_COLONS = /[\uA789\u2236\uFE13\uFE55\uFF1A\u02D0\u02F8]/g;
const FANCY_SPACES = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\t]/g;
const INVISIBLE =
  /[\u00AD\u200B\u200D\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFFD]/g;
const PRIVATE_USE = /[\uE000-\uF8FF]/g;
const COMPAT_FORMS = /[\uFB00-\uFB06\uFB50-\uFDFF\uFE70-\uFEFC]+/g;

/**
 * Plain text from what a PDF stores: look-alike colons become ':', unusual spaces become plain
 * ones, invisible joiners and direction marks go, ligatures and Arabic presentation forms become
 * letters, and a symbol-font bullet at the start of a line becomes '•'.
 */
export function normalizeReaderText(text: string): string {
  return text
    .replace(/\u00AD\s*$/, '-')
    .replace(ODD_COLONS, ':')
    .replace(FANCY_SPACES, ' ')
    .replace(INVISIBLE, '')
    .replace(/^\s*[\uE000-\uF8FF]\s*/, '\u2022 ')
    .replace(PRIVATE_USE, '')
    .replace(COMPAT_FORMS, forms => forms.normalize('NFKC'))
    .replace(/ {2,}/g, ' ')
    .trim();
}

/**
 * Splits the runs into lines by their baseline. Text stored in drawn order (see `isVisualOrder`)
 * is put in drawing order, left to right, before it is turned into reading order, since pdf.js
 * hands its runs over in the order the file lists them, which need not be the drawing order;
 * such files also mark line ends in the middle of a drawn line, so only the baseline counts.
 */
export function readerLines(items: readonly ReaderTextItem[]): ReaderLine[] {
  const lines: ReaderLine[] = [];
  let parts: { str: string; x: number; width: number; rtl: boolean }[] = [];
  let y = 0;
  let height = 0;
  const flush = (): void => {
    const joined = parts.map(part => part.str).join('');
    const visual = isVisualOrder(joined);
    const ordered = visual
      ? [...parts]
          .sort((a, b) => a.x - b.x)
          .map((part, index, sorted) => {
            const drawn = part.rtl ? [...part.str].reverse().join('') : part.str;
            const before = sorted[index - 1];
            const gap = before ? part.x - (before.x + before.width) : 0;
            return gap > height * CELL_GAP ? ' ' + drawn : drawn;
          })
          .join('')
      : parts
          .map((part, index) => {
            const before = parts[index - 1];
            if (!before || !before.width || /\s$/.test(before.str) || /^\s/.test(part.str)) {
              return part.str;
            }
            const gap = part.x - (before.x + before.width);
            return gap > height * WORD_GAP ? ' ' + part.str : part.str;
          })
          .join('');
    const text = normalizeReaderText(toLogicalOrder(ordered.replace(/\s+/g, ' ').trim()));
    if (text) {
      const inked = parts.filter(part => part.str.trim());
      const left = Math.min(...inked.map(part => part.x));
      const right = Math.max(
        ...inked.map(part => part.x + (part.width || part.str.length * height * CHAR_WIDTH))
      );
      lines.push({ text, y, height, left, right });
    }
    parts = [];
    height = 0;
  };
  for (const item of items) {
    const itemY = item.transform[5] ?? 0;
    if (parts.length && height && Math.abs(itemY - y) > height * 0.5) flush();
    if (!parts.length) y = itemY;
    parts.push({
      str: item.str,
      x: item.transform[4] ?? 0,
      width: item.width ?? 0,
      rtl: item.dir === 'rtl',
    });
    height = Math.max(height, item.height || Math.abs(item.transform[3] ?? 0));
    if (item.hasEOL && !parts.some(part => isVisualOrder(part.str))) flush();
  }
  flush();
  return lines;
}

function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The most common value after rounding to `step`; ties go to the smaller value. */
function mode(values: readonly number[], step: number): number {
  const counts = new Map<number, number>();
  for (const value of values) {
    const key = Math.round(value / step) * step;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0;
  let bestCount = -1;
  for (const [key, count] of counts) {
    if (count > bestCount || (count === bestCount && key < best)) {
      best = key;
      bestCount = count;
    }
  }
  return best;
}

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿ]/g;
const LATIN = /[A-Za-z]/g;

function isArabic(text: string): boolean {
  return (text.match(ARABIC)?.length ?? 0) > (text.match(LATIN)?.length ?? 0);
}

function furnitureKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[0-9٠-٩۰-۹]+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The lines nearest the top and bottom of a page, where running headers and footers sit. */
function edgeLines(lines: readonly ReaderLine[]): Set<ReaderLine> {
  const byHeight = [...lines].sort((a, b) => b.y - a.y);
  return new Set([...byHeight.slice(0, 2), ...byHeight.slice(-2)]);
}

/**
 * Leaves out running headers and footers: page numbers at the top or bottom of a page, and a
 * line found at the top or bottom of most pages (a logo's text, the contract's title), ignoring
 * the numbers in it.
 */
export function stripPageFurniture(pages: readonly (readonly ReaderLine[])[]): ReaderLine[][] {
  const edges = pages.map(edgeLines);
  const seen = new Map<string, number>();
  edges.forEach(edge => {
    for (const key of new Set([...edge].map(line => furnitureKey(line.text)))) {
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  });
  const withText = pages.filter(lines => lines.length).length;
  const repeats = (key: string): boolean => {
    const count = seen.get(key) ?? 0;
    if (withText < 2 || key.length < 1) return false;
    if (withText === 2) return count === 2;
    return count >= Math.max(3, Math.ceil(withText * 0.5));
  };
  return pages.map((lines, index) =>
    lines.filter(line => {
      if (!edges[index].has(line)) return true;
      const key = furnitureKey(line.text);
      if (PAGE_NUMBER.test(key)) return false;
      return !(repeats(key) && line.text.length <= 120);
    })
  );
}

interface LineInfo {
  line: ReaderLine;
  heading: boolean;
  marker: string | null;
  arabic: boolean;
  width: number;
}

/**
 * Rebuilds a page's paragraphs from its lines. A line runs on from the one before when the gap
 * is the page's usual line gap and the line before neither ends a sentence early nor is a heading;
 * a hyphen that broke a word at the end of a line is taken out. Headings (larger text, a short
 * centred line, a short line in capitals or one starting "Article", "البند"…) and list items
 * (1. / a) / • / ١-) keep their own blocks.
 */
export function readerBlocks(lines: readonly ReaderLine[]): ReaderBlock[] {
  if (!lines.length) return [];
  const bodySize =
    median(lines.filter(line => line.text.length > 20).map(line => line.height)) ||
    median(lines.map(line => line.height));
  const gaps: number[] = [];
  lines.forEach((line, index) => {
    const before = lines[index - 1];
    const gap = before ? before.y - line.y : 0;
    if (before && gap > 0 && gap < Math.max(before.height, line.height) * 3) gaps.push(gap);
  });
  const lineGap = median(gaps) || bodySize * 1.2;
  const leftEdge = Math.min(...lines.map(line => line.left));
  const rightEdge = Math.max(...lines.map(line => line.right));
  const blockWidth = Math.max(1, rightEdge - leftEdge);
  const bodyLeft =
    mode(
      lines.filter(line => line.text.length > 20).map(line => line.left),
      2
    ) || leftEdge;

  const infos: LineInfo[] = lines.map(line => {
    const width = line.right - line.left;
    const marker = LIST_MARKER.exec(line.text)?.[1] ?? null;
    const sentence = SENTENCE_END.test(line.text) && !/:$/.test(line.text);
    const short = line.text.length <= HEADING_MAX;
    const larger = bodySize > 0 && line.height >= bodySize * HEADING_SIZE;
    const centre = (line.left + line.right) / 2;
    const centred =
      Math.abs(centre - (leftEdge + rightEdge) / 2) < blockWidth * 0.06 &&
      line.left - leftEdge > blockWidth * 0.12 &&
      width < blockWidth * 0.7;
    const letters = line.text.replace(/[^A-Za-z]/g, '');
    const capitals =
      letters.length >= 3 && letters === letters.toUpperCase() && line.text.length <= 60;
    const named = HEADING_WORD.test(line.text) && line.text.length <= 70;
    const heading = short && !marker && (larger || ((centred || capitals || named) && !sentence));
    return { line, heading, marker, arabic: isArabic(line.text), width };
  });

  const blocks: { kind: ReaderBlockKind; text: string; marker?: string }[] = [];
  let current: { kind: ReaderBlockKind; text: string; marker?: string } | null = null;
  const push = (info: LineInfo): void => {
    if (info.marker) {
      current = {
        kind: 'item',
        marker: info.marker.trim(),
        text: info.line.text.slice(info.marker.length).trimStart(),
      };
    } else {
      current = { kind: info.heading ? 'heading' : 'paragraph', text: info.line.text };
    }
    blocks.push(current);
  };

  infos.forEach((info, index) => {
    const before = infos[index - 1];
    if (!before || !current) {
      push(info);
      return;
    }
    const gap = before.line.y - info.line.y;
    const wideGap = gap <= 0 || gap > lineGap * PARAGRAPH_GAP;
    const beforeShort = before.width < blockWidth * SHORT_LINE;
    const ends = SENTENCE_END.test(before.line.text);
    const indented = before.arabic
      ? false
      : info.line.left - bodyLeft > Math.max(bodySize * 1.5, blockWidth * 0.04) &&
        before.line.left - bodyLeft <= bodySize * 0.5;
    const bothShort =
      before.width < blockWidth * 0.5 &&
      info.width < blockWidth * 0.5 &&
      !SOFT_END.test(before.line.text);
    const breaks =
      wideGap ||
      !!info.marker ||
      info.heading !== before.heading ||
      (beforeShort && ends) ||
      (ends && indented) ||
      (/:$/.test(before.line.text) && info.width < blockWidth * 0.5) ||
      bothShort;
    const glued =
      !wideGap &&
      !info.marker &&
      info.heading === before.heading &&
      breaksInsideToken(before.line.text, info.line.text);
    if (breaks && !glued) {
      push(info);
      return;
    }
    const block: { text: string } = current;
    if (HYPHEN_END.test(block.text)) {
      const kept = LOWER_START.test(info.line.text) ? block.text.slice(0, -1) : block.text;
      block.text = kept + info.line.text;
    } else {
      block.text = joinLineText(block.text, info.line.text);
    }
  });

  return blocks.map(block => ({ ...block, text: block.text.replace(/ {2,}/g, ' ').trim() }));
}

/** A block as one line of plain text, its list marker included. */
export function blockText(block: ReaderBlock): string {
  return block.marker ? `${block.marker} ${block.text}` : block.text;
}

/** Joins a page's text into paragraphs, headings and list items, as plain strings. */
export function readerParagraphs(items: readonly ReaderTextItem[]): string[] {
  return readerBlocks(readerLines(items)).map(blockText);
}

/** Every page's blocks, with running headers, footers and page numbers left out. */
export function reconstructPages(pages: readonly (readonly ReaderTextItem[])[]): ReaderBlock[][] {
  return stripPageFurniture(pages.map(readerLines)).map(readerBlocks);
}

const TRAILING_PUNCTUATION = /[.,;:)\]»"'”’]+$/;

/** Whether the space between two words splits one email address or web address. */
function splitsAddress(tail: string, head: string): boolean {
  if (/@$/.test(tail)) return /^[\p{L}\p{N}]/u.test(head);
  if (/^@/.test(head)) return /[\p{L}\p{N}._+-]$/u.test(tail);
  const at = tail.lastIndexOf('@');
  if (at > 0) {
    const domain = tail.slice(at + 1);
    const rest = head.replace(TRAILING_PUNCTUATION, '');
    if (!/^[\p{L}\p{N}.-]+$/u.test(rest)) return false;
    return /[.-]$/.test(domain) || (!domain.includes('.') && rest.includes('.'));
  }
  if (/^(https?:\/\/|www\.)/i.test(tail) && /[/.\-_?=&#%]$/.test(tail)) {
    return /^[\p{L}\p{N}/.\-_?=&#%~]/u.test(head);
  }
  return false;
}

/** Whether a line break falls inside one token: an email, a web address or a long number. */
export function breaksInsideToken(before: string, after: string): boolean {
  if (/\s$/.test(before) || /^\s/.test(after)) return false;
  const tail = /\S+$/.exec(before)?.[0] ?? '';
  const head = /^\S+/.exec(after)?.[0] ?? '';
  if (!tail || !head) return false;
  if (splitsAddress(tail, head)) return true;
  const digits = head.replace(TRAILING_PUNCTUATION, '');
  return (
    /^\+?[0-9٠-٩]{4,}$/.test(tail) &&
    /^[0-9٠-٩]{2,}$/.test(digits) &&
    tail.replace('+', '').length + digits.length <= 15
  );
}

/** Two lines of one paragraph, joined by a space unless the break cut a token in two. */
export function joinLineText(before: string, after: string): string {
  return breaksInsideToken(before, after) ? before + after : `${before} ${after}`;
}

/**
 * Text whose lines were already joined by spaces: an email or web address cut at a line end is put
 * back together. Numbers are left alone, since a space inside a number is often printed on purpose.
 */
export function repairBrokenTokens(text: string): string {
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  const joined = lines.reduce((all, line) => (all ? joinLineText(all, line) : line), '');
  const out: string[] = [];
  for (const word of joined.split(' ')) {
    const last = out[out.length - 1];
    if (last !== undefined && word && splitsAddress(last, word)) out[out.length - 1] = last + word;
    else out.push(word);
  }
  return out.join(' ').replace(/ {2,}/g, ' ').trim();
}

const LABEL_VALUE = /^([^:：]{1,40}?)\s*[:：]\s*(.+)$/u;

/** "Name : Ahmed" as a label and its value; null for any other text, a time such as 10:30 among them. */
export function labelValueOf(text: string): [string, string] | null {
  const match = LABEL_VALUE.exec(text.trim());
  if (!match) return null;
  const label = match[1].trim();
  const value = match[2].trim();
  if (!/\p{L}/u.test(label) || label.split(/\s+/).length > 5) return null;
  if (!value || value.startsWith('//') || value.length > 100) return null;
  if (SENTENCE_END.test(label) || /[.!?؟]\s/.test(value)) return null;
  return [label, value];
}

/** A stray mark the PDF left on its own: one character that is not a number, or a few dots and dashes. */
export function isNoise(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if ([...trimmed].length === 1) return !/\p{N}/u.test(trimmed);
  return trimmed.length <= 3 && /^[\p{P}\p{S}\s]+$/u.test(trimmed);
}

/** Paragraphs that are a label and its value become definition rows; stray marks are left out. */
export function withDefinitionRows(blocks: readonly ReaderBlock[]): ReaderBlock[] {
  return blocks
    .filter(block => block.kind !== 'paragraph' || !isNoise(block.text))
    .map(block => {
      if (block.kind !== 'paragraph') return block;
      const pair = labelValueOf(block.text);
      return pair ? { kind: 'row', text: pair.join(' : '), cells: pair, pair: true } : block;
    });
}

/** A block, or a picture, and how far down its page it starts, in points. */
export interface ReaderPlaced<T> {
  readonly top: number;
  readonly item: T;
}

/**
 * Puts the pictures among the text in reading order: each one goes before the first block that
 * starts below its top, so a logo stays above the title and a signature under its label.
 */
export function placeFigures<T>(
  flow: readonly ReaderPlaced<T>[],
  figures: readonly ReaderPlaced<T>[]
): T[] {
  const waiting = [...figures].sort((a, b) => a.top - b.top);
  const out: T[] = [];
  for (const block of flow) {
    while (waiting.length && waiting[0].top <= block.top + 1) out.push(waiting.shift()!.item);
    out.push(block.item);
  }
  for (const figure of waiting) out.push(figure.item);
  return out;
}

/**
 * Which side a picture floats to when text runs beside it: a narrow picture in the outer part of
 * the text area. Null when it stands on its own lines.
 */
export function figureSide(
  box: { x: number; width: number },
  frame: { left: number; right: number },
  besideText: boolean
): 'left' | 'right' | null {
  const width = frame.right - frame.left;
  if (!besideText || width <= 0 || box.width > width * 0.45) return null;
  const centre = box.x + box.width / 2;
  if (centre < frame.left + width * 0.35) return 'left';
  if (centre > frame.right - width * 0.35) return 'right';
  return null;
}
