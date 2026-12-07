import { LATENT, readBorder, StyleSheet } from './styles';
import { attr, child, childrenNamed, kids, make, W_NS, withProp } from './xml';
import { StyleKind } from './style-defs.enum';

export { StyleKind };

/**
 * Style definitions in styles.xml (ECMA-376 Part 1, 17.7.4): listing, creating, changing and
 * deleting w:style elements. A style is written as the differences from the style it is based on,
 * so it keeps inheriting what it does not set, as Word does. Unknown children are kept.
 */
/** The formatting a style gives, in the units of the file: twips, points for the size, RRGGBB colours. */
export interface StyleSpec {
  name: string;
  kind: StyleKind;
  basedOn: string | null;
  next: string | null;
  font: string;
  size: number;
  color: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: string;
  rtl: boolean;
  before: number;
  after: number;
  /** Line spacing in 240ths of a line; null when the style uses exact or at-least spacing. */
  line: number | null;
  start: number;
  end: number;
  /** First line indent; negative values are a hanging indent. */
  firstLine: number;
  /** Colour of a single box border, or null for none. */
  border: string | null;
  shading: string | null;
  keepNext: boolean;
  /** Outline level 0-8, or null for body text. */
  outline: number | null;
}

export interface StyleInfo {
  id: string;
  name: string;
  kind: StyleKind;
  /** A built-in style the document does not define yet; it is added when first used. */
  latent: boolean;
  custom: boolean;
  protected: boolean;
  /** w:semiHidden or w:hidden: left out of the recommended list. */
  hidden: boolean;
  priority: number;
}

/** Child order of CT_Style (17.7.4.17). */
const STYLE_ORDER = [
  'name',
  'aliases',
  'basedOn',
  'next',
  'link',
  'autoRedefine',
  'hidden',
  'uiPriority',
  'semiHidden',
  'unhideWhenUsed',
  'qFormat',
  'locked',
  'personal',
  'personalCompose',
  'personalReply',
  'rsid',
  'pPr',
  'rPr',
  'tblPr',
  'trPr',
  'tcPr',
  'tblStylePr',
];
/** Styles Word never lets you delete. */
const PROTECTED =
  /^(normal|heading [1-9]|title|default paragraph font|normal table|table normal|no list)$/i;
/** A style id no document uses: its chain is empty, so it resolves to the document defaults. */
const NO_STYLE = '\u0000';

export function findStyle(root: Element, id: string): Element | null {
  return childrenNamed(root, 'style').find(s => attr(s, 'styleId') === id) ?? null;
}

function setChild(style: Element, name: string, value: Element | null) {
  child(style, name)?.remove();
  if (!value) return;
  const rank = STYLE_ORDER.indexOf(name);
  const before =
    kids(style).find(c => c.namespaceURI === W_NS && STYLE_ORDER.indexOf(c.localName) > rank) ??
    null;
  style.insertBefore(value, before);
}

const valEl = (name: string, val: string | null) => (val === null ? null : make(name, { val }));

/** Every style the panes show: defined ones (linked character halves folded into their paragraph style) and missing built-ins. */
export function listStyles(doc: Document | null): StyleInfo[] {
  const all = childrenNamed(doc?.documentElement, 'style');
  const byId = new Map(all.map(s => [attr(s, 'styleId') ?? '', s]));
  const out: StyleInfo[] = [];
  for (const s of all) {
    const type = attr(s, 'type') ?? 'paragraph';
    const id = attr(s, 'styleId') ?? '';
    const link = attr(child(s, 'link'), 'val');
    const partner = link ? byId.get(link) : undefined;
    if (type === 'numbering' || !id) continue;
    // The character half of a linked style is shown as its paragraph style.
    if (type === 'character' && partner && attr(partner, 'type') === 'paragraph') continue;
    const name = attr(child(s, 'name'), 'val') ?? id;
    out.push({
      id,
      name,
      kind: type === 'paragraph' && partner ? StyleKind.Linked : (type as StyleKind),
      latent: false,
      custom: attr(s, 'customStyle') === '1' || attr(s, 'customStyle') === 'true',
      protected: ['1', 'true'].includes(attr(s, 'default') ?? '') || PROTECTED.test(name),
      hidden: !!child(s, 'semiHidden') || !!child(s, 'hidden'),
      priority: Number(attr(child(s, 'uiPriority'), 'val') ?? 99),
    });
  }
  for (const [id, name] of LATENT) {
    if (out.some(s => s.id === id || s.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({
      id,
      name,
      kind: StyleKind.Paragraph,
      latent: true,
      custom: false,
      protected: true,
      hidden: false,
      priority: id === 'Title' ? 10 : 9,
    });
  }
  return out.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
}

/** The resolved formatting of a style, as Word's Modify Style dialog shows it. */
export function specOf(sheet: StyleSheet, id: string | null, kind: StyleKind): StyleSpec {
  const def = id ? sheet.styles.get(id) : undefined;
  const sid = id ?? NO_STYLE;
  const pPr = make('pPr');
  pPr.appendChild(
    make('pStyle', {
      val: kind === StyleKind.Paragraph || kind === StyleKind.Linked ? sid : NO_STYLE,
    })
  );
  const rPr = kind === StyleKind.Character ? make('rPr') : null;
  rPr?.appendChild(make('rStyle', { val: sid }));
  const table = kind === StyleKind.Table ? sid : null;
  const a = sheet.para(pPr, table);
  const r = sheet.run(rPr, pPr, table);
  const rtl = !!a.bidi;
  // A table style's border is the table's (w:tblBorders), a paragraph style's the paragraph's (w:pBdr).
  const tblBorder = table
    ? sheet
        .tableStyleChain(table)
        .map(s => child(child(s.tblPr, 'tblBorders'), 'top'))
        .filter(Boolean)
        .pop()
    : null;
  const border = table ? readBorder(tblBorder ?? null) : (a.borders?.top ?? a.borders?.left);
  return {
    name: def?.name ?? '',
    kind,
    basedOn: def?.basedOn ?? null,
    next: def?.next ?? null,
    font: rtl ? r.fontCs : r.font,
    size: rtl ? r.sizeCs : r.size,
    color: r.color ? r.color.slice(1).toUpperCase() : null,
    bold: rtl ? r.boldCs : r.bold,
    italic: rtl ? r.italicCs : r.italic,
    underline: !!r.underline,
    align: a.jc ?? 'left',
    rtl,
    before: a.before ?? 0,
    after: a.after ?? 0,
    line: !a.lineRule || a.lineRule === 'auto' ? (a.line ?? 240) : null,
    start: a.left ?? 0,
    end: a.right ?? 0,
    firstLine: a.hanging ? -a.hanging : (a.firstLine ?? 0),
    border:
      border && border.style !== 'none' && border.style !== 'nil'
        ? border.color.slice(1).toUpperCase()
        : null,
    shading: a.shade ? a.shade.slice(1).toUpperCase() : null,
    keepNext: !!a.keepNext,
    outline: a.outlineLvl !== undefined && a.outlineLvl < 9 ? a.outlineLvl : null,
  };
}

/** A style id from the name: its ASCII letters and digits, made unique. Arabic names get "Style1", "Style2"... */
export function newStyleId(root: Element, name: string, suffix = ''): string {
  const taken = new Set(
    childrenNamed(root, 'style').map(s => (attr(s, 'styleId') ?? '').toLowerCase())
  );
  const base = (name.replace(/[^A-Za-z0-9]/g, '') || 'Style') + suffix;
  let id = base;
  for (let n = 1; taken.has(id.toLowerCase()); n++) id = base + n;
  return id;
}

/** Whether another style already has this name; names compare without case, as in Word. */
export function nameTaken(doc: Document | null, name: string, except: string | null): boolean {
  const n = name.trim().toLowerCase();
  return childrenNamed(doc?.documentElement, 'style').some(
    s => attr(s, 'styleId') !== except && (attr(child(s, 'name'), 'val') ?? '').toLowerCase() === n
  );
}

/** Styles a style may be based on: same type, and not itself or one based on it (no loops). */
export function basedOnChoices(
  sheet: StyleSheet,
  id: string | null,
  kind: StyleKind
): { id: string; name: string }[] {
  const type = kind === StyleKind.Linked ? 'paragraph' : kind;
  const loops = (s: string) => {
    for (
      let cur: string | null = s, n = 0;
      cur && n < 50;
      cur = sheet.styles.get(cur)?.basedOn ?? null, n++
    )
      if (cur === id) return true;
    return false;
  };
  return [...sheet.styles.values()]
    .filter(s => s.type === type && !loops(s.id))
    .map(s => ({ id: s.id, name: s.name }));
}

/** Adds a new custom style and returns its id. A linked style also gets its character half. */
export function createStyle(doc: Document, sheet: StyleSheet, spec: StyleSpec): string {
  const root = doc.documentElement;
  const type = spec.kind === StyleKind.Linked ? 'paragraph' : spec.kind;
  const id = newStyleId(root, spec.name);
  const el = make('style', { type, customStyle: '1', styleId: id });
  root.appendChild(el);
  setChild(el, 'qFormat', make('qFormat'));
  if (spec.kind === StyleKind.Linked) {
    const charId = newStyleId(root, spec.name, 'Char');
    const ch = make('style', { type: 'character', customStyle: '1', styleId: charId });
    setChild(ch, 'name', make('name', { val: `${spec.name.trim()} Char` }));
    if (sheet.styles.get('DefaultParagraphFont')?.type === 'character')
      setChild(ch, 'basedOn', make('basedOn', { val: 'DefaultParagraphFont' }));
    setChild(ch, 'link', make('link', { val: id }));
    root.appendChild(ch);
    setChild(el, 'link', make('link', { val: charId }));
  }
  writeStyle(doc, sheet, id, { ...spec, next: spec.next ?? (type === 'paragraph' ? id : null) });
  return id;
}

/** Writes a style's name, base, next style and formatting; only what differs from its base is stored. */
export function writeStyle(doc: Document, sheet: StyleSheet, id: string, spec: StyleSpec) {
  const root = doc.documentElement;
  const el = findStyle(root, id);
  if (!el) return;
  const kind = spec.kind;
  const basedOn =
    spec.basedOn &&
    spec.basedOn !== id &&
    basedOnChoices(sheet, id, kind).some(c => c.id === spec.basedOn)
      ? spec.basedOn
      : null;
  setChild(el, 'name', make('name', { val: spec.name.trim() }));
  setChild(el, 'basedOn', valEl('basedOn', basedOn));
  if (kind === StyleKind.Paragraph || kind === StyleKind.Linked)
    setChild(el, 'next', valEl('next', spec.next));
  const parent = specOf(sheet, basedOn, kind);
  if (kind !== StyleKind.Character)
    setChild(
      el,
      'pPr',
      paraProps(
        child(el, 'pPr'),
        kind === StyleKind.Table ? { ...spec, border: parent.border } : spec,
        parent
      )
    );
  const rPr = runProps(child(el, 'rPr'), spec, parent);
  setChild(el, 'rPr', rPr);
  if (kind === StyleKind.Table)
    setChild(el, 'tblPr', tableBorders(child(el, 'tblPr'), spec.border));
  const link = attr(child(el, 'link'), 'val');
  const partner = link ? findStyle(root, link) : null;
  if (partner && attr(partner, 'type') === 'character') {
    setChild(partner, 'name', make('name', { val: `${spec.name.trim()} Char` }));
    setChild(partner, 'rPr', rPr ? (rPr.cloneNode(true) as Element) : null);
  }
}

function paraProps(pPr: Element | null, s: StyleSpec, p: StyleSpec): Element | null {
  let out = pPr;
  const set = (name: string, el: Element | null) => (out = withProp(out, 'pPr', name, el));
  if (s.align !== p.align) set('jc', make('jc', { val: s.align }));
  else set('jc', null);
  if (s.rtl !== p.rtl) set('bidi', make('bidi', s.rtl ? {} : { val: '0' }));
  else set('bidi', null);
  if (s.keepNext !== p.keepNext) set('keepNext', make('keepNext', s.keepNext ? {} : { val: '0' }));
  else set('keepNext', null);
  set(
    'outlineLvl',
    s.outline !== p.outline ? make('outlineLvl', { val: String(s.outline ?? 9) }) : null
  );
  const spacing =
    (child(out, 'spacing')?.cloneNode(true) as Element | undefined) ?? make('spacing');
  setAttr(spacing, 'before', s.before !== p.before ? s.before : null);
  setAttr(spacing, 'after', s.after !== p.after ? s.after : null);
  if (s.line !== null) {
    setAttr(spacing, 'line', s.line !== p.line ? s.line : null);
    setAttr(spacing, 'lineRule', s.line !== p.line ? 'auto' : null);
  }
  for (const a of ['beforeAutospacing', 'afterAutospacing'])
    if (s.before !== p.before || s.after !== p.after) setAttr(spacing, a, null);
  set('spacing', spacing.attributes.length ? spacing : null);
  const ind = (child(out, 'ind')?.cloneNode(true) as Element | undefined) ?? make('ind');
  for (const a of ['start', 'end', 'startChars', 'endChars', 'firstLineChars', 'hangingChars'])
    setAttr(ind, a, null);
  setAttr(ind, 'left', s.start !== p.start ? s.start : null);
  setAttr(ind, 'right', s.end !== p.end ? s.end : null);
  const first = s.firstLine !== p.firstLine;
  setAttr(ind, 'firstLine', first && s.firstLine >= 0 ? s.firstLine : null);
  setAttr(ind, 'hanging', first && s.firstLine < 0 ? -s.firstLine : null);
  set('ind', ind.attributes.length ? ind : null);
  if (s.border !== p.border) {
    const bdr = make('pBdr');
    for (const side of ['top', 'left', 'bottom', 'right']) {
      bdr.appendChild(
        make(
          side,
          s.border ? { val: 'single', sz: '4', space: '1', color: s.border } : { val: 'nil' }
        )
      );
    }
    set('pBdr', bdr);
  } else set('pBdr', null);
  if (s.shading !== p.shading)
    set('shd', make('shd', { val: 'clear', color: 'auto', fill: s.shading ?? 'auto' }));
  else set('shd', null);
  return out;
}

function runProps(rPr: Element | null, s: StyleSpec, p: StyleSpec): Element | null {
  let out = rPr;
  const set = (name: string, el: Element | null) => (out = withProp(out, 'rPr', name, el));
  if (s.font !== p.font)
    set('rFonts', make('rFonts', { ascii: s.font, hAnsi: s.font, eastAsia: s.font, cs: s.font }));
  else set('rFonts', null);
  const size = s.size !== p.size ? String(Math.round(s.size * 2)) : null;
  set('sz', valEl('sz', size));
  set('szCs', valEl('szCs', size));
  for (const [on, was, names] of [
    [s.bold, p.bold, ['b', 'bCs']],
    [s.italic, p.italic, ['i', 'iCs']],
  ] as const) {
    for (const n of names) set(n, on !== was ? make(n, on ? {} : { val: '0' }) : null);
  }
  set(
    'u',
    s.underline !== p.underline ? make('u', { val: s.underline ? 'single' : 'none' }) : null
  );
  set('color', s.color !== p.color ? make('color', { val: s.color ?? 'auto' }) : null);
  return out;
}

function tableBorders(tblPr: Element | null, color: string | null): Element | null {
  if (!color) return withProp(tblPr, 'tblPr', 'tblBorders', null);
  const b = make('tblBorders');
  for (const side of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
    b.appendChild(make(side, { val: 'single', sz: '4', space: '0', color }));
  return withProp(tblPr, 'tblPr', 'tblBorders', b);
}

function setAttr(el: Element, name: string, value: string | number | null) {
  if (value === null) el.removeAttributeNS(W_NS, name);
  else el.setAttributeNS(W_NS, 'w:' + name, String(value));
}

/**
 * Removes a style. Styles based on it take its base, `next` and `link` references to it go, and
 * its linked character half goes too. Returns the removed ids so the text can drop them.
 */
export function deleteStyle(doc: Document, id: string): string[] {
  const root = doc.documentElement;
  const el = findStyle(root, id);
  if (!el) return [];
  const removed = [id];
  const link = attr(child(el, 'link'), 'val');
  const partner = link ? findStyle(root, link) : null;
  if (partner && attr(child(partner, 'link'), 'val') === id) {
    partner.remove();
    removed.push(link!);
  }
  const base = attr(child(el, 'basedOn'), 'val');
  el.remove();
  for (const s of childrenNamed(root, 'style')) {
    if (removed.includes(attr(child(s, 'basedOn'), 'val') ?? ''))
      setChild(s, 'basedOn', valEl('basedOn', base));
    if (removed.includes(attr(child(s, 'next'), 'val') ?? '')) setChild(s, 'next', null);
    if (removed.includes(attr(child(s, 'link'), 'val') ?? '')) setChild(s, 'link', null);
  }
  return removed;
}

/** Merges direct paragraph and run properties into a style ("Update to Match Selection"). */
export function mergeIntoStyle(doc: Document, id: string, pPr: Element[], rPr: Element[]) {
  const root = doc.documentElement;
  const el = findStyle(root, id);
  if (!el) return;
  const type = attr(el, 'type');
  if (type !== 'character') {
    let p = child(el, 'pPr');
    for (const c of pPr) p = withProp(p, 'pPr', c.localName, c.cloneNode(true) as Element);
    setChild(el, 'pPr', p);
  }
  let r = child(el, 'rPr');
  for (const c of rPr) r = withProp(r, 'rPr', c.localName, c.cloneNode(true) as Element);
  setChild(el, 'rPr', r);
  const link = attr(child(el, 'link'), 'val');
  const partner = link ? findStyle(root, link) : null;
  if (partner) setChild(partner, 'rPr', r ? (r.cloneNode(true) as Element) : null);
}
