import type { HiddenInline, Inline, TabInline, TextInline } from './model';
import { isDeleted } from './revisions';
import type { RunStyle } from './styles.types';
import { fillTransparency, solidTextFill, withW14 } from './text-effects';
import { child, kids, make, onOff, W14_NS, W_NS, withProp, XML_NS } from './xml';
import { CharCase, CharPosition, CharRelief, CharStrike } from './char-format.enum';

export { CharCase, CharPosition, CharRelief, CharStrike };

/**
 * Everything Word's Font dialog (Collabora's Format > Character) sets on a run. Colours are
 * RRGGBB, '' for automatic or none; lengths are in points, scale and offsets in percent.
 */
export interface CharFormat {
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  fontCs: string;
  sizeCs: number;
  boldCs: boolean;
  italicCs: boolean;
  color: string;
  transparency: number;
  strike: CharStrike;
  caps: CharCase;
  relief: CharRelief;
  outline: boolean;
  shadow: boolean;
  hidden: boolean;
  position: CharPosition;
  /** How far raised or lowered text moves, in percent of the font size. */
  offset: number;
  scale: number;
  spacing: number;
  /** Kerning for fonts of this size and above; 0 is off. */
  kern: number;
  border: string;
  shading: string;
}

export const CHAR_FORMAT_KEYS: readonly (keyof CharFormat)[] = [
  'font',
  'size',
  'bold',
  'italic',
  'fontCs',
  'sizeCs',
  'boldCs',
  'italicCs',
  'color',
  'transparency',
  'strike',
  'caps',
  'relief',
  'outline',
  'shadow',
  'hidden',
  'position',
  'offset',
  'scale',
  'spacing',
  'kern',
  'border',
  'shading',
];

/** Word's limits: scale 1-600 %, spacing within ±1584 pt, kerning up to 1638 pt. */
export const SCALE_RANGE = [1, 600] as const;
export const SPACING_LIMIT = 1584;
export const KERN_LIMIT = 1638;
export const DEFAULT_OFFSET = 33;

const hex = (css: string | null | undefined): string =>
  css && /^#[0-9A-Fa-f]{6}$/.test(css) ? css.slice(1).toUpperCase() : '';
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The dialog's starting values for a resolved run style. */
export function readCharFormat(s: RunStyle): CharFormat {
  const raise = s.raise ?? 0;
  const position =
    s.vertAlign === 'superscript'
      ? CharPosition.Superscript
      : s.vertAlign === 'subscript'
        ? CharPosition.Subscript
        : raise > 0
          ? CharPosition.Raised
          : raise < 0
            ? CharPosition.Lowered
            : CharPosition.Normal;
  return {
    font: s.font,
    size: s.size,
    bold: s.bold,
    italic: s.italic,
    fontCs: s.fontCs,
    sizeCs: s.sizeCs,
    boldCs: s.boldCs,
    italicCs: s.italicCs,
    color: hex(s.color),
    transparency: s.transparency ?? 0,
    strike: s.dstrike ? CharStrike.Double : s.strike ? CharStrike.Single : CharStrike.None,
    caps: s.caps ? CharCase.Caps : s.smallCaps ? CharCase.SmallCaps : CharCase.None,
    relief:
      s.effects?.relief === 'emboss'
        ? CharRelief.Emboss
        : s.effects?.relief === 'imprint'
          ? CharRelief.Engrave
          : CharRelief.None,
    outline: !!s.effects?.outline,
    shadow: !!s.effects?.shadow,
    hidden: !!s.hidden,
    position,
    offset: raise ? Math.round((Math.abs(raise) / (s.size * 2)) * 100) : DEFAULT_OFFSET,
    scale: s.scale ?? 100,
    spacing: Math.round(s.letterSpacing * 15 * 5) / 100,
    kern: s.kern ? s.kern / 2 : 0,
    border: s.border ? hex(s.border) || '000000' : '',
    shading: hex(s.shade),
  };
}

const flag = (rPr: Element | null, name: string, on: boolean) =>
  withProp(rPr, 'rPr', name, on ? make(name) : make(name, { val: '0' }));
const drop = (rPr: Element | null, name: string) => withProp(rPr, 'rPr', name, null);
const value = (rPr: Element | null, name: string, val: string | null) =>
  withProp(rPr, 'rPr', name, val === null ? null : make(name, { val }));

function withFonts(rPr: Element | null, latin?: string, complex?: string): Element | null {
  const el = (child(rPr, 'rFonts')?.cloneNode(true) as Element | undefined) ?? make('rFonts');
  const set = (name: string, v: string) => el.setAttributeNS(W_NS, 'w:' + name, v);
  const unset = (name: string) => el.removeAttributeNS(W_NS, name);
  if (latin) {
    for (const n of ['ascii', 'hAnsi', 'eastAsia']) set(n, latin);
    for (const n of ['asciiTheme', 'hAnsiTheme', 'eastAsiaTheme']) unset(n);
  }
  if (complex) {
    set('cs', complex);
    unset('cstheme');
  }
  return withProp(rPr, 'rPr', 'rFonts', el);
}

/**
 * w:rPr with the changed settings written; what `change` leaves out stays as it is. `now` gives the
 * values the change is read against (the font size for a raised offset, the colour for a
 * transparency). Writes only elements Word knows, in schema order.
 */
export function applyCharFormat(
  rPr: Element | null,
  change: Partial<CharFormat>,
  now: CharFormat
): Element | null {
  let r = rPr;
  const c = change;
  if (c.font !== undefined || c.fontCs !== undefined) r = withFonts(r, c.font, c.fontCs);
  if (c.size !== undefined) r = value(r, 'sz', String(Math.round(c.size * 2)));
  if (c.sizeCs !== undefined) r = value(r, 'szCs', String(Math.round(c.sizeCs * 2)));
  for (const [key, name] of [
    ['bold', 'b'],
    ['italic', 'i'],
    ['boldCs', 'bCs'],
    ['italicCs', 'iCs'],
  ] as const)
    if (c[key] !== undefined) r = flag(r, name, c[key]);
  if (c.color !== undefined) r = value(r, 'color', c.color || null);
  if (c.color !== undefined || c.transparency !== undefined) {
    const color = c.color ?? now.color;
    const transparency = clamp(Math.round(c.transparency ?? now.transparency), 0, 100);
    const own = kids(r).find(e => e.namespaceURI === W14_NS && e.localName === 'textFill');
    if (transparency) r = withW14(r, 'textFill', solidTextFill(color || '000000', transparency));
    else if (own && fillTransparency(own)) r = withW14(r, 'textFill', null);
  }
  if (c.strike !== undefined) {
    r = c.strike === CharStrike.Single ? flag(r, 'strike', true) : drop(r, 'strike');
    r = c.strike === CharStrike.Double ? flag(r, 'dstrike', true) : drop(r, 'dstrike');
  }
  if (c.caps !== undefined) {
    r = c.caps === CharCase.Caps ? flag(r, 'caps', true) : drop(r, 'caps');
    r = c.caps === CharCase.SmallCaps ? flag(r, 'smallCaps', true) : drop(r, 'smallCaps');
  }
  if (c.relief !== undefined) {
    r = c.relief === CharRelief.Emboss ? flag(r, 'emboss', true) : drop(r, 'emboss');
    r = c.relief === CharRelief.Engrave ? flag(r, 'imprint', true) : drop(r, 'imprint');
  }
  if (c.outline !== undefined) r = c.outline ? flag(r, 'outline', true) : drop(r, 'outline');
  if (c.shadow !== undefined) r = c.shadow ? flag(r, 'shadow', true) : drop(r, 'shadow');
  if (c.hidden !== undefined) r = c.hidden ? flag(r, 'vanish', true) : drop(r, 'vanish');
  if (c.position !== undefined || c.offset !== undefined) {
    const position = c.position ?? now.position;
    const sup = position === CharPosition.Superscript;
    const sub = position === CharPosition.Subscript;
    r = value(r, 'vertAlign', sup ? 'superscript' : sub ? 'subscript' : null);
    const size = c.size ?? now.size;
    const half = Math.round((clamp(c.offset ?? now.offset, 0, 100) / 100) * size * 2);
    const raise =
      position === CharPosition.Raised ? half : position === CharPosition.Lowered ? -half : 0;
    r = value(r, 'position', raise ? String(raise) : null);
  }
  if (c.scale !== undefined) {
    const scale = Math.round(clamp(c.scale, SCALE_RANGE[0], SCALE_RANGE[1]));
    r = value(r, 'w', scale === 100 ? null : String(scale));
  }
  if (c.spacing !== undefined) {
    const twips = Math.round(clamp(c.spacing, -SPACING_LIMIT, SPACING_LIMIT) * 20);
    r = value(r, 'spacing', twips ? String(twips) : null);
  }
  if (c.kern !== undefined) {
    const half = Math.round(clamp(c.kern, 0, KERN_LIMIT) * 2);
    r = value(r, 'kern', half ? String(half) : null);
  }
  if (c.border !== undefined)
    r = withProp(
      r,
      'rPr',
      'bdr',
      c.border ? make('bdr', { val: 'single', sz: '4', space: '0', color: c.border }) : null
    );
  if (c.shading !== undefined)
    r = withProp(
      r,
      'rPr',
      'shd',
      c.shading ? make('shd', { val: 'clear', color: 'auto', fill: c.shading }) : null
    );
  return r;
}

/** The settings of `next` that differ from `before`. */
export function charFormatChanges(before: CharFormat, next: CharFormat): Partial<CharFormat> {
  const out: Partial<CharFormat> = {};
  for (const k of CHAR_FORMAT_KEYS)
    if (next[k] !== before[k]) (out as Record<string, unknown>)[k] = next[k];
  if (out.offset !== undefined && out.position === undefined) out.position = next.position;
  return out;
}

/** Text of a hidden-text run (w:vanish holding only text and tabs), or null for anything else. */
export function hiddenRunText(el: Element): string | null {
  if (el.namespaceURI !== W_NS || el.localName !== 'r') return null;
  if (!onOff(child(child(el, 'rPr'), 'vanish'))) return null;
  let text = '';
  for (const c of kids(el)) {
    if (c.namespaceURI !== W_NS) return null;
    if (c.localName === 't') text += c.textContent ?? '';
    else if (c.localName === 'tab') text += '\t';
    else if (c.localName !== 'rPr') return null;
  }
  return text || null;
}

/** A text or tab inline turned into the preserved run the parser makes of hidden text. */
export function hideText(inl: TextInline | TabInline): HiddenInline {
  const r = make('r');
  if (inl.rPr) r.appendChild(inl.rPr.cloneNode(true));
  if (inl.kind === 'tab') r.appendChild(make('tab'));
  else {
    const t = make(isDeleted(inl.wrap) ? 'delText' : 't');
    t.textContent = inl.text;
    if (/^\s|\s$|\s\s/.test(inl.text)) t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    r.appendChild(t);
  }
  return { kind: 'hidden', el: r, rPr: inl.rPr, wrap: inl.wrap };
}

/**
 * Editable inlines for a hidden-text run, still carrying w:vanish so the edit that shows them is
 * recorded (and tracked) like any formatting change; null when the run is not plain hidden text.
 */
export function revealHidden(inl: HiddenInline): Inline[] | null {
  const text = hiddenRunText(inl.el);
  if (text === null || isDeleted(inl.wrap)) return null;
  const out: Inline[] = [];
  text.split('\t').forEach((part, k) => {
    if (k) out.push({ kind: 'tab', rPr: inl.rPr, wrap: inl.wrap });
    if (part) out.push({ kind: 'text', text: part, rPr: inl.rPr, wrap: inl.wrap });
  });
  return out;
}

/** A text colour (#rrggbb, or automatic black) with a transparency in percent, as rgba(). */
export function withTransparency(color: string | null, transparency: number): string {
  const n = parseInt((color || '#000000').replace('#', ''), 16) || 0;
  const alpha = +Math.max(0, Math.min(1, 1 - transparency / 100)).toFixed(3);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Whether a run property container switches hidden text on directly. */
export const vanishes = (rPr: Element | null): boolean => !!onOff(child(rPr, 'vanish'));
