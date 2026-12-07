import { cssFont } from './pdf-text-edit';
import { TEXT_FONTS } from './constants/text-edit.constants';
import { type TextBox } from './models/text-edit-text-box.model';
import { type TextStyle } from './models/text-edit-text-style.model';
import { RunStyleKey } from './enums/run-style-key.enum';
import { ScriptPosition } from './enums/script-position.enum';
import { scriptRise } from './pdf-char-look';
import { SCRIPT_SCALE } from './constants/char-look.constants';
import type { RunStyle } from './types/text-runs-run-style.types';
import type { TextRun } from './models/text-runs-text-run.model';
import { RUN_STYLE_KEYS, RUN_ATTR } from './constants/text-runs.constants';
import type { RunStyleState } from './types/text-runs-run-style-state.types';
export { RunStyleKey };

const HEX = /^#[0-9a-f]{6}$/i;
const FONT_KEYS = new Set<string>(TEXT_FONTS.map(font => font.key));

/** The box's runs; a box without them is one run of its text. */
export function runsOf(box: Pick<TextBox, 'text' | 'runs'>): readonly TextRun[] {
  if (box.runs?.length) return box.runs;
  return box.text ? [{ text: box.text }] : [];
}

/** Only the run keys of a style change. */
export function pickRunStyle(change: Partial<TextStyle>): Partial<RunStyle> {
  const picked: Partial<Record<RunStyleKey, unknown>> = {};
  for (const key of RUN_STYLE_KEYS) if (key in change) picked[key] = change[key];
  return picked as Partial<RunStyle>;
}

/** The box style with a run's own formatting over it. */
export function resolveStyle(base: TextStyle, style: Partial<RunStyle> | undefined): TextStyle {
  return style ? { ...base, ...style } : base;
}

function compact(
  style: Partial<RunStyle> | undefined,
  base?: TextStyle
): Partial<RunStyle> | undefined {
  if (!style) return undefined;
  const out: Partial<Record<RunStyleKey, unknown>> = {};
  let any = false;
  for (const key of RUN_STYLE_KEYS) {
    const value = style[key];
    if (value === undefined || (base && base[key] === value)) continue;
    out[key] = value;
    any = true;
  }
  return any ? (out as Partial<RunStyle>) : undefined;
}

export function sameStyle(
  a: Partial<RunStyle> | undefined,
  b: Partial<RunStyle> | undefined
): boolean {
  for (const key of RUN_STYLE_KEYS)
    if ((a?.[key] ?? undefined) !== (b?.[key] ?? undefined)) return false;
  return true;
}

/** Drops empty runs and joins neighbours that look the same; keys equal to `base` are dropped too. */
export function normalizeRuns(runs: readonly TextRun[], base?: TextStyle): TextRun[] {
  const out: TextRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const style = compact(run.style, base);
    const last = out[out.length - 1];
    if (last && sameStyle(last.style, style))
      out[out.length - 1] = style
        ? { text: last.text + run.text, style }
        : { text: last.text + run.text };
    else out.push(style ? { text: run.text, style } : { text: run.text });
  }
  return out;
}

/** Cuts the runs so that `at` falls on a run edge; returns the runs and the index of the run starting there. */
function splitAt(runs: readonly TextRun[], at: number): { runs: TextRun[]; index: number } {
  const out: TextRun[] = [];
  let pos = 0;
  let index = -1;
  for (const run of runs) {
    const end = pos + run.text.length;
    if (index < 0 && at > pos && at < end) {
      out.push({ ...run, text: run.text.slice(0, at - pos) });
      index = out.length;
      out.push({ ...run, text: run.text.slice(at - pos) });
    } else {
      if (index < 0 && at === pos) index = out.length;
      out.push(run);
    }
    pos = end;
  }
  return { runs: out, index: index < 0 ? out.length : index };
}

function clampRange(runs: readonly TextRun[], start: number, end: number): [number, number] {
  const length = runs.reduce((sum, run) => sum + run.text.length, 0);
  const a = Math.max(0, Math.min(start, length));
  const b = Math.max(a, Math.min(end, length));
  return [a, b];
}

/** Gives the characters from `start` to `end` the `change`, splitting the runs at its edges. */
export function applyRunStyle(
  runs: readonly TextRun[],
  start: number,
  end: number,
  change: Partial<RunStyle>,
  base?: TextStyle
): TextRun[] {
  const [a, b] = clampRange(runs, start, end);
  if (a === b) return normalizeRuns(runs, base);
  const first = splitAt(runs, a);
  const second = splitAt(first.runs, b);
  const out = second.runs.map((run, i) =>
    i >= first.index && i < second.index
      ? { text: run.text, style: { ...run.style, ...change } }
      : run
  );
  return normalizeRuns(out, base);
}

/** The run style of the character at `index`; past the end, the last character's. */
function styleOfChar(runs: readonly TextRun[], index: number): Partial<RunStyle> | undefined {
  let pos = 0;
  for (const run of runs) {
    if (index < pos + run.text.length) return run.style;
    pos += run.text.length;
  }
  return runs[runs.length - 1]?.style;
}

/**
 * The style typed text takes at a place: over a selection, its first character's (as Word);
 * at a caret, the character before it, or the one after it at the start.
 */
export function styleForInsert(
  runs: readonly TextRun[],
  start: number,
  end: number
): Partial<RunStyle> | undefined {
  if (!runs.length) return undefined;
  if (end > start || start === 0) return styleOfChar(runs, start);
  return styleOfChar(runs, start - 1);
}

/** Replaces the characters from `start` to `end` with `inserted` (typing, deleting, pasting plain text). */
export function replaceRange(
  runs: readonly TextRun[],
  start: number,
  end: number,
  inserted: string
): TextRun[] {
  const [a, b] = clampRange(runs, start, end);
  return insertRuns(
    runs,
    a,
    b,
    inserted ? [{ text: inserted, style: styleForInsert(runs, a, b) }] : []
  );
}

/** Replaces the characters from `start` to `end` with runs of their own formatting (pasting rich text). */
export function insertRuns(
  runs: readonly TextRun[],
  start: number,
  end: number,
  inserted: readonly TextRun[]
): TextRun[] {
  const [a, b] = clampRange(runs, start, end);
  const first = splitAt(runs, a);
  const second = splitAt(first.runs, b);
  return normalizeRuns([
    ...second.runs.slice(0, first.index),
    ...inserted,
    ...second.runs.slice(second.index),
  ]);
}

/** The runs between two offsets, cut to fit. */
export function sliceRuns(runs: readonly TextRun[], start: number, end: number): TextRun[] {
  const [a, b] = clampRange(runs, start, end);
  const first = splitAt(runs, a);
  const second = splitAt(first.runs, b);
  return normalizeRuns(second.runs.slice(first.index, second.index));
}

/**
 * The value of each run key over a range, against the box style: one value when every character
 * shares it, 'mixed' otherwise. An empty range reads the character the caret would type with.
 */
export function styleAt(
  runs: readonly TextRun[],
  start: number,
  end: number,
  base: TextStyle
): RunStyleState {
  const [a, b] = clampRange(runs, start, end);
  const styles: Partial<RunStyle>[] = [];
  if (a === b) styles.push(styleForInsert(runs, a, b) ?? {});
  else {
    let pos = 0;
    for (const run of runs) {
      const runEnd = pos + run.text.length;
      if (runEnd > a && pos < b) styles.push(run.style ?? {});
      pos = runEnd;
    }
  }
  const state: Partial<Record<RunStyleKey, unknown>> = {};
  for (const key of RUN_STYLE_KEYS) {
    const values = new Set(
      styles.map(style => (style[key] === undefined ? base[key] : style[key]))
    );
    state[key] = values.size === 1 ? [...values][0] : 'mixed';
  }
  return state as RunStyleState;
}

/** Removes the given keys from every run, so the box style shows through. */
export function clearRunKeys(
  runs: readonly TextRun[],
  keys: readonly RunStyleKey[],
  base?: TextStyle
): TextRun[] {
  if (!keys.length) return normalizeRuns(runs, base);
  return normalizeRuns(
    runs.map(run => {
      if (!run.style) return run;
      const style: Partial<Record<RunStyleKey, unknown>> = { ...run.style };
      for (const key of keys) delete style[key];
      return { text: run.text, style: style as Partial<RunStyle> };
    }),
    base
  );
}

/**
 * The runs a box keeps after a change: none when one look covers the whole text (the box style
 * then holds it), so plain boxes stay exactly as they were.
 */
export function settleRuns(
  runs: readonly TextRun[],
  style: TextStyle
): { runs: readonly TextRun[] | undefined; style: TextStyle } {
  const clean = normalizeRuns(runs, style);
  if (clean.length === 0) return { runs: undefined, style };
  if (clean.length === 1) return { runs: undefined, style: resolveStyle(style, clean[0].style) };
  return { runs: clean, style };
}

/**
 * Where an edit happened between two texts: the replaced range of `before` and what replaced it.
 * With the caret known, the unchanged end is taken from after the caret, so a letter typed next to
 * the same letter lands where it was typed.
 */
export function diffText(
  before: string,
  after: string,
  caret?: number
): { start: number; end: number; inserted: string } {
  const maxSuffix = Math.min(
    before.length,
    after.length,
    caret === undefined ? Infinity : Math.max(0, after.length - caret)
  );
  let suffix = 0;
  while (
    suffix < maxSuffix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  )
    suffix++;
  const maxPrefix = Math.min(before.length - suffix, after.length - suffix);
  let prefix = 0;
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix++;
  return {
    start: prefix,
    end: before.length - suffix,
    inserted: after.slice(prefix, after.length - suffix),
  };
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );
}

function clipboardCss(style: Partial<RunStyle>): string {
  const parts: string[] = [];
  if (style.bold !== undefined) parts.push(`font-weight:${style.bold ? 700 : 400}`);
  if (style.italic !== undefined) parts.push(`font-style:${style.italic ? 'italic' : 'normal'}`);
  if (style.underline !== undefined || style.strike !== undefined) {
    const lines = [style.underline ? 'underline' : '', style.strike ? 'line-through' : ''].filter(
      Boolean
    );
    parts.push(`text-decoration:${lines.join(' ') || 'none'}`);
  }
  if (style.color && HEX.test(style.color)) parts.push(`color:${style.color}`);
  if (style.highlight && HEX.test(style.highlight))
    parts.push(`background-color:${style.highlight}`);
  if (typeof style.size === 'number' && style.size > 0) parts.push(`font-size:${style.size}pt`);
  const family = TEXT_FONTS.find(font => font.key === style.font)?.family;
  if (family) parts.push(`font-family:${family}`);
  return parts.join(';');
}

/** Rich clipboard HTML of runs: a span each, with inline style and its exact formatting in a data attribute. */
export function runsToHtml(runs: readonly TextRun[], base?: TextStyle): string {
  return runs
    .map(run => {
      const own = pickRunStyle(
        (base ? resolveStyle(base, run.style) : (run.style ?? {})) as Partial<TextStyle>
      );
      return `<span ${RUN_ATTR}="${escapeHtml(JSON.stringify(own))}" style="${escapeHtml(clipboardCss(own))}">${escapeHtml(run.text)}</span>`;
    })
    .join('');
}

/** A stable key of a run style, to tell whether the editable's spans still match the runs. */
export function runKey(style: Partial<RunStyle> | undefined): string {
  if (!style) return '';
  return RUN_STYLE_KEYS.map(key => (style[key] === undefined ? '' : String(style[key]))).join('|');
}

/** The CSS of a span showing a run while it is typed in, at `scale` pixels per point. */
export function editorSpanCss(style: TextStyle, scale: number, appFamily: string): string {
  const lines =
    [style.underline ? 'underline' : '', style.strike ? 'line-through' : '']
      .filter(Boolean)
      .join(' ') || 'none';
  const scripted = style.script === ScriptPosition.Super || style.script === ScriptPosition.Sub;
  return (
    `font:${cssFont(style, style.size * (scripted ? SCRIPT_SCALE : 1) * scale, appFamily)};` +
    (style.smallCaps ? 'font-variant-caps:small-caps;' : '') +
    (style.letterSpacing ? `letter-spacing:${style.letterSpacing * scale}px;` : '') +
    (scripted ? `vertical-align:${scriptRise(style) * scale}px;` : '') +
    `color:${HEX.test(style.color) ? style.color : 'inherit'};` +
    `text-decoration:${lines};` +
    (style.highlight && HEX.test(style.highlight) ? `background-color:${style.highlight};` : '')
  );
}

/**
 * Fills the editable with a span per run, each with the run's resolved look (decorations and
 * highlight live on the spans, so a run can turn them off). Built as nodes, never as HTML.
 */
export function paintRuns(
  el: HTMLElement,
  runs: readonly TextRun[],
  base: TextStyle,
  scale: number,
  appFamily: string,
  paragraphGap = 0
): void {
  const doc = el.ownerDocument;
  const looks = new Map<string, string>();
  let i = 0;
  for (; i < runs.length; i++) {
    const run = runs[i];
    const key = runKey(run.style);
    let css = looks.get(key);
    if (css === undefined) {
      css = editorSpanCss(resolveStyle(base, run.style), scale, appFamily);
      looks.set(key, css);
    }
    const endsParagraph = endsParagraphAt(runs, i, paragraphGap);
    if (endsParagraph) css += `;display:inline-block;margin-bottom:${paragraphGap}px`;
    let span = el.childNodes[i] as HTMLElement | undefined;
    if (!span || span.nodeName !== 'SPAN' || span.hasAttribute('data-tail')) {
      span = doc.createElement('span');
      el.insertBefore(span, el.childNodes[i] ?? null);
    }
    if (span.getAttribute('data-run-key') !== key) span.setAttribute('data-run-key', key);
    if (endsParagraph !== span.hasAttribute('data-para'))
      span.toggleAttribute('data-para', endsParagraph);
    if (span.getAttribute('data-css') !== css) {
      span.setAttribute('data-css', css);
      span.style.cssText = css;
    }
    if (
      span.childNodes.length !== 1 ||
      span.firstChild!.nodeType !== Node.TEXT_NODE ||
      span.textContent !== run.text
    )
      span.textContent = run.text;
  }
  while (el.childNodes.length > i) el.removeChild(el.lastChild!);
  if (runs.length && runs[runs.length - 1].text.endsWith('\n')) {
    const tail = doc.createElement('br');
    tail.setAttribute('data-tail', '');
    el.appendChild(tail);
  }
}

/** The runs cut after every line break, so each paragraph's last piece can carry the gap that follows it. */
export function splitParagraphRuns(runs: readonly TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const run of runs) {
    for (const text of run.text.match(/[^\n]*\n|[^\n]+/g) ?? []) {
      out.push(run.style ? { text, style: run.style } : { text });
    }
  }
  return out.length ? out : [...runs];
}

const endsParagraphAt = (runs: readonly TextRun[], index: number, gap: number): boolean =>
  gap > 0 && index < runs.length - 1 && runs[index].text.endsWith('\n');

/** Whether the editable's spans still show exactly these runs (then typing needs no repaint). */
export function domMatchesRuns(
  el: HTMLElement,
  runs: readonly TextRun[],
  paragraphGap = 0
): boolean {
  const nodes = el.childNodes;
  const tail = runs.length && runs[runs.length - 1].text.endsWith('\n') ? 1 : 0;
  if (nodes.length !== runs.length + tail) return false;
  for (let i = 0; i < runs.length; i++) {
    const node = nodes[i] as HTMLElement;
    if (
      node.nodeName !== 'SPAN' ||
      node.childNodes.length > 1 ||
      node.getAttribute('data-run-key') !== runKey(runs[i].style) ||
      node.hasAttribute('data-para') !== endsParagraphAt(runs, i, paragraphGap) ||
      node.textContent !== runs[i].text
    )
      return false;
  }
  return !tail || nodes[runs.length].nodeName === 'BR';
}

/** The plain text of an editable, whatever the browser put in it: text, line breaks and blocks. */
export function readEditableText(el: HTMLElement): string {
  let text = '';
  let lastLeaf: Node | null = el;
  while (lastLeaf?.lastChild) lastLeaf = lastLeaf.lastChild;
  const walk = (node: Node, top: boolean): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.nodeValue ?? '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    if (element.nodeName === 'BR') {
      // Browsers leave a trailing <br> as a placeholder in an emptied editable; it is not a new line.
      if (!element.hasAttribute('data-tail') && element !== lastLeaf) text += '\n';
      return;
    }
    const block = !top && (element.nodeName === 'DIV' || element.nodeName === 'P');
    if (block && text && !text.endsWith('\n')) text += '\n';
    element.childNodes.forEach(child => walk(child, false));
  };
  walk(el, true);
  return text;
}

/** Keeps only valid run keys and values from anything (a pasted data attribute, say). */
export function cleanRunStyle(value: unknown): Partial<RunStyle> {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const out: Partial<Record<RunStyleKey, unknown>> = {};
  for (const key of ['bold', 'italic', 'underline', 'strike', 'smallCaps'] as const)
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
  if (Object.values(ScriptPosition).includes(raw['script'] as ScriptPosition))
    out.script = raw['script'];
  const color = toHex(raw['color']);
  if (color) out.color = color;
  if (raw['highlight'] === null) out.highlight = null;
  else {
    const highlight = toHex(raw['highlight']);
    if (highlight) out.highlight = highlight;
  }
  if (typeof raw['size'] === 'number' && isFinite(raw['size']))
    out.size = Math.max(4, Math.min(144, raw['size']));
  if (typeof raw['font'] === 'string' && FONT_KEYS.has(raw['font'])) out.font = raw['font'];
  if (typeof raw['letterSpacing'] === 'number' && isFinite(raw['letterSpacing']))
    out.letterSpacing = Math.max(-2, Math.min(20, raw['letterSpacing']));
  return out as Partial<RunStyle>;
}

/** #rgb, #rrggbb or rgb()/rgba() as #rrggbb; null for anything else or a transparent colour. */
export function toHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map(c => c + c).join('');
  const rgb = v.match(
    /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+%?))?\s*\)$/
  );
  if (!rgb) return null;
  if (rgb[4] !== undefined && parseFloat(rgb[4]) === 0) return null;
  return (
    '#' +
    [rgb[1], rgb[2], rgb[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('')
  );
}

const SKIP = new Set([
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'NOSCRIPT',
  'HEAD',
  'TITLE',
  'META',
  'LINK',
  'OBJECT',
  'IFRAME',
  'SVG',
  'MATH',
]);
const BLOCK = new Set([
  'P',
  'DIV',
  'LI',
  'TR',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
  'UL',
  'OL',
  'TABLE',
  'SECTION',
  'ARTICLE',
]);
const MARK_HIGHLIGHT = '#fff176';

function styleFromElement(el: Element, inherited: Partial<RunStyle>): Partial<RunStyle> {
  const style: Partial<Record<RunStyleKey, unknown>> = { ...inherited };
  const tag = el.tagName.toUpperCase();
  if (tag === 'B' || tag === 'STRONG') style.bold = true;
  if (tag === 'I' || tag === 'EM') style.italic = true;
  if (tag === 'U' || tag === 'INS') style.underline = true;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') style.strike = true;
  if (tag === 'MARK') style.highlight = MARK_HIGHLIGHT;
  const data = el.getAttribute(RUN_ATTR);
  if (data) {
    try {
      return { ...style, ...cleanRunStyle(JSON.parse(data)) } as Partial<RunStyle>;
    } catch {
      // A broken marker falls back to the inline style below.
    }
  }
  const inline = (el as HTMLElement).style;
  if (!inline) return style as Partial<RunStyle>;
  const weight = inline.fontWeight;
  if (weight) style.bold = weight === 'bold' || weight === 'bolder' || +weight >= 600;
  if (inline.fontStyle)
    style.italic = inline.fontStyle === 'italic' || inline.fontStyle === 'oblique';
  const decoration = inline.textDecorationLine || inline.textDecoration;
  if (decoration) {
    style.underline = decoration.includes('underline');
    style.strike = decoration.includes('line-through');
  }
  const color = toHex(inline.color);
  if (color) style.color = color;
  const background = toHex(inline.backgroundColor);
  if (background) style.highlight = background;
  const size = (inline.fontSize ?? '').match(/^([\d.]+)(pt|px)$/);
  if (size)
    style.size = Math.max(
      4,
      Math.min(144, Math.round((size[2] === 'px' ? +size[1] * 0.75 : +size[1]) * 2) / 2)
    );
  const family = (inline.fontFamily ?? '').toLowerCase();
  if (family) {
    const font = TEXT_FONTS.find(f => f.key !== 'app' && family.includes(f.label.toLowerCase()));
    if (font) style.font = font.key;
  }
  return style as Partial<RunStyle>;
}

/**
 * Runs from pasted HTML. Only text and the run keys survive: no element, attribute, script or
 * other style gets through; blocks and line breaks become new lines.
 */
export function htmlToRuns(html: string): TextRun[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const runs: TextRun[] = [];
  const newline = (): void => {
    let last = runs[runs.length - 1];
    if (last && last.text.endsWith(' ')) {
      const trimmed = last.text.replace(/ +$/, '');
      if (trimmed) runs[runs.length - 1] = { ...last, text: trimmed };
      else runs.pop();
      last = runs[runs.length - 1];
    }
    if (last && !last.text.endsWith('\n')) runs.push({ text: '\n', style: last.style });
  };
  const walk = (node: Node, style: Partial<RunStyle>, pre: boolean): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = node.nodeValue ?? '';
      if (pre) text = text.replace(/\r\n?/g, '\n');
      else {
        text = text.replace(/[\r\n\t ]+/g, ' ');
        const last = runs[runs.length - 1];
        if (text.startsWith(' ') && (!last || last.text.endsWith('\n') || last.text.endsWith(' ')))
          text = text.slice(1);
      }
      if (text) runs.push({ text, style });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    if (tag === 'BR') {
      runs.push({ text: '\n', style });
      return;
    }
    const block = BLOCK.has(tag);
    if (block) newline();
    const own = styleFromElement(el, style);
    el.childNodes.forEach(child => walk(child, own, pre || tag === 'PRE'));
    if (block) newline();
  };
  walk(doc.body, {}, false);
  const clean = normalizeRuns(
    runs.map(run => ({ text: run.text, style: cleanRunStyle(run.style) }))
  );
  while (clean.length && clean[clean.length - 1].text.endsWith('\n')) {
    const last = clean[clean.length - 1];
    const text = last.text.replace(/\n+$/, '');
    if (text) clean[clean.length - 1] = { ...last, text };
    else clean.pop();
  }
  return clean;
}

/** Pasted runs given the caret's look underneath, so text without formatting of its own matches its place. */
export function inheritStyle(
  runs: readonly TextRun[],
  caret: Partial<RunStyle> | undefined
): TextRun[] {
  return runs.map(run => ({ text: run.text, style: { ...caret, ...run.style } }));
}
