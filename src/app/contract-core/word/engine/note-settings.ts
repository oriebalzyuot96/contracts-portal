/**
 * Footnote and endnote settings of the document (w:footnotePr and w:endnotePr in the settings part):
 * how the marks are numbered and when the count starts again. The separator notes the elements
 * also list stay as they are.
 */
import { attr, child, kids, make, numAttr } from './xml';

export type NoteRestart = 'continuous' | 'eachSect' | 'eachPage';

export interface NoteKindSettings {
  /** ST_NumberFormat: decimal, lowerRoman, upperRoman, lowerLetter, upperLetter, arabicAbjad, arabicAlpha, hindiNumbers or chicago. */
  fmt: string;
  start: number;
  restart: NoteRestart;
  /** Footnotes: pageBottom or beneathText, or sectEnd; endnotes: docEnd or sectEnd. */
  pos: NotePos;
}

export interface NoteSettings {
  foot: NoteKindSettings;
  end: NoteKindSettings;
}

export type NotePos = 'pageBottom' | 'beneathText' | 'sectEnd' | 'docEnd';

export const DEFAULT_FOOT: NoteKindSettings = { fmt: 'decimal', start: 1, restart: 'continuous', pos: 'pageBottom' };
export const DEFAULT_END: NoteKindSettings = { fmt: 'decimal', start: 1, restart: 'continuous', pos: 'docEnd' };

export const defaultNoteSettings = (): NoteSettings => ({ foot: { ...DEFAULT_FOOT }, end: { ...DEFAULT_END } });

const RESTARTS: readonly NoteRestart[] = ['continuous', 'eachSect', 'eachPage'];
const CHICAGO = ['*', '†', '‡', '§'];
const SETTING_ORDER = ['pos', 'numFmt', 'numStart', 'numRestart'];

const POSITIONS: readonly NotePos[] = ['pageBottom', 'beneathText', 'sectEnd', 'docEnd'];

function readKind(el: Element | null, base: NoteKindSettings): NoteKindSettings {
  const restart = attr(child(el, 'numRestart'), 'val') as NoteRestart | null;
  const pos = attr(child(el, 'pos'), 'val') as NotePos | null;
  const allowed = base.pos === 'pageBottom' ? ['pageBottom', 'beneathText', 'sectEnd'] : ['docEnd', 'sectEnd'];
  return {
    fmt: attr(child(el, 'numFmt'), 'val') ?? base.fmt,
    start: Math.max(1, numAttr(child(el, 'numStart'), 'val') ?? base.start),
    restart: restart && RESTARTS.includes(restart) ? restart : base.restart,
    pos: pos && POSITIONS.includes(pos) && allowed.includes(pos) ? pos : base.pos,
  };
}

export function readNoteSettings(root: Element | undefined): NoteSettings {
  return {
    foot: readKind(child(root, 'footnotePr'), DEFAULT_FOOT),
    end: readKind(child(root, 'endnotePr'), DEFAULT_END),
  };
}

export const sameNoteKind = (a: NoteKindSettings, b: NoteKindSettings) =>
  a.fmt === b.fmt && a.start === b.start && a.restart === b.restart && a.pos === b.pos;

/** Writes one of the two elements: only what differs from the defaults, before the separator notes. */
export function writeNoteKind(root: Element, name: 'footnotePr' | 'endnotePr', s: NoteKindSettings): Element | null {
  const base = name === 'footnotePr' ? DEFAULT_FOOT : DEFAULT_END;
  const el = child(root, name) ?? make(name);
  for (const c of kids(el)) if (SETTING_ORDER.includes(c.localName)) c.remove();
  const settings: [string, Record<string, string>][] = [];
  if (s.pos !== base.pos) settings.push(['pos', { val: s.pos }]);
  if (s.fmt !== base.fmt) settings.push(['numFmt', { val: s.fmt }]);
  if (s.start !== base.start) settings.push(['numStart', { val: String(s.start) }]);
  if (s.restart !== base.restart) settings.push(['numRestart', { val: s.restart }]);
  const first = kids(el)[0] ?? null;
  for (const [tag, attrs] of settings) el.insertBefore(make(tag, attrs), first);
  return kids(el).length ? el : null;
}

/** The mark of the n-th note in a number format; the Chicago style cycles * † ‡ § and doubles them. */
export function noteMark(n: number, fmt: string, format: (n: number, fmt: string) => string): string {
  if (fmt === 'chicago') return CHICAGO[(n - 1) % CHICAGO.length].repeat(Math.ceil(n / CHICAGO.length));
  return format(n, fmt);
}
