import { attr, child, childrenNamed, kids, make, numAttr, W_NS } from './xml';
import { readParaAttrs } from './styles';
import { fontName, hexColor } from './safe';

const listFont = (name: string | null) => (name ? fontName(name, '') || null : null);

/**
 * List definitions in numbering.xml (ECMA-376 Part 1, 17.9): an abstract definition (w:abstractNum)
 * with nine levels, and list instances (w:num) that use it, with level overrides (w:lvlOverride).
 */
export interface LevelSpec {
  /** ST_NumberFormat: decimal, lowerLetter, upperRoman, arabicAbjad, arabicAlpha, hindiNumbers, bullet... */
  format: string;
  /** w:lvlText: the bullet, or the number text where %1..%9 stand for the levels' numbers. */
  text: string;
  start: number;
  /** w:lvlJc: left, center or right (the start, centre or end in a right-to-left paragraph). */
  align: string;
  /** Text indent from the start margin, and how far the number hangs before it, in twips. */
  indent: number;
  hanging: number;
  font: string | null;
  color: string | null;
  bold: boolean;
  /** w:lvlRestart: restart after this 1-based level; 0 never; null after the level above. */
  restart: number | null;
  /** w:isLgl: every level's number shown as an Arabic digit (legal numbering). */
  legal: boolean;
  /** w:pStyle: the paragraph style linked to the level, such as Heading1. */
  style: string | null;
  /** w:suff: tab, space or nothing after the number. */
  suffix: string;
}

export interface ListSpec {
  multi: boolean;
  levels: LevelSpec[];
}

export const LEVELS = 9;
const TWIPS_STEP = 720;
const HANGING = 360;

/** A level with Word's usual indents: each level 0.5" further in, the number hanging 0.25". */
export function level(i: number, format: string, text: string, multi = false): LevelSpec {
  const hanging = multi ? HANGING + 72 * i : HANGING;
  return {
    format, text, start: 1, align: 'left',
    indent: multi ? 360 * (i + 1) + 72 * ((i * (i + 1)) / 2) : TWIPS_STEP * (i + 1), hanging,
    font: null, color: null, bold: false, restart: null, legal: false, style: null, suffix: 'tab',
  };
}

/** A whole definition from per-level formats and texts; shorter lists repeat over the nine levels. */
export function listSpec(multi: boolean, levels: { format: string; text: string; style?: string | null }[]): ListSpec {
  return {
    multi,
    levels: Array.from({ length: LEVELS }, (_, i) => {
      const src = levels[i % levels.length];
      const text = multi || src.format === 'bullet' ? src.text : src.text.replace(/%1/g, `%${i + 1}`);
      return { ...level(i, src.format, text, multi), style: levels[i]?.style ?? null };
    }),
  };
}

/** Reads a list instance's levels, with its overrides applied. */
export function readList(doc: Document | null, numId: string): ListSpec | null {
  const root = doc?.documentElement;
  const num = childrenNamed(root, 'num').find((n) => attr(n, 'numId') === numId);
  const abs = childrenNamed(root, 'abstractNum').find((a) => attr(a, 'abstractNumId') === attr(child(num, 'abstractNumId'), 'val'));
  if (!num || !abs) return null;
  const levels: LevelSpec[] = [];
  for (let i = 0; i < LEVELS; i++) {
    const over = childrenNamed(num, 'lvlOverride').find((o) => numAttr(o, 'ilvl') === i);
    const el = child(over, 'lvl') ?? childrenNamed(abs, 'lvl').find((l) => (numAttr(l, 'ilvl') ?? 0) === i);
    const spec = el ? readLevel(el) : level(i, 'decimal', `%${i + 1}.`);
    const start = numAttr(child(over, 'startOverride'), 'val');
    levels.push(start === null ? spec : { ...spec, start });
  }
  const type = attr(child(abs, 'multiLevelType'), 'val');
  return { multi: type === 'multilevel', levels };
}

function readLevel(l: Element): LevelSpec {
  const ind = readParaAttrs(child(l, 'pPr'));
  const rPr = child(l, 'rPr');
  const color = attr(child(rPr, 'color'), 'val');
  return {
    format: attr(child(l, 'numFmt'), 'val') ?? 'decimal',
    text: attr(child(l, 'lvlText'), 'val') ?? '',
    start: numAttr(child(l, 'start'), 'val') ?? 1,
    align: attr(child(l, 'lvlJc'), 'val') ?? 'left',
    indent: ind.left ?? 0,
    hanging: ind.hanging ?? 0,
    font: listFont(attr(child(rPr, 'rFonts'), 'ascii') ?? attr(child(rPr, 'rFonts'), 'cs')),
    color: hexColor(color)?.slice(1) ?? null,
    bold: !!child(rPr, 'b'),
    restart: numAttr(child(l, 'lvlRestart'), 'val'),
    legal: !!child(l, 'isLgl'),
    style: attr(child(l, 'pStyle'), 'val'),
    suffix: attr(child(l, 'suff'), 'val') ?? 'tab',
  };
}

/** CT_Lvl in schema order: start, numFmt, lvlRestart, pStyle, isLgl, suff, lvlText, lvlJc, pPr, rPr. */
function writeLevel(i: number, s: LevelSpec): Element {
  const l = make('lvl', { ilvl: String(i) });
  const add = (name: string, attrs?: Record<string, string>) => l.appendChild(make(name, attrs));
  add('start', { val: String(Math.max(0, Math.round(s.start))) });
  add('numFmt', { val: s.format });
  if (s.restart !== null && i > 0) add('lvlRestart', { val: String(s.restart) });
  if (s.style) add('pStyle', { val: s.style });
  if (s.legal) add('isLgl');
  if (s.suffix !== 'tab') add('suff', { val: s.suffix });
  add('lvlText', { val: s.text });
  add('lvlJc', { val: s.align });
  const pPr = make('pPr');
  pPr.appendChild(make('ind', { left: String(Math.round(s.indent)), hanging: String(Math.round(s.hanging)) }));
  l.appendChild(pPr);
  const rPr = make('rPr');
  if (s.font) rPr.appendChild(make('rFonts', { ascii: s.font, hAnsi: s.font, cs: s.font, hint: 'default' }));
  if (s.bold) ['b', 'bCs'].forEach((n) => rPr.appendChild(make(n)));
  if (s.color) rPr.appendChild(make('color', { val: s.color }));
  if (rPr.children.length) l.appendChild(rPr);
  return l;
}

const ids = (root: Element, name: string, a: string) => childrenNamed(root, name).map((c) => numAttr(c, a) ?? 0);

/** Adds an abstract definition and a list instance of it; returns the new w:numId. */
export function addList(doc: Document, spec: ListSpec): string {
  const root = doc.documentElement;
  const abstractId = String(Math.max(-1, ...ids(root, 'abstractNum', 'abstractNumId')) + 1);
  const abs = make('abstractNum', { abstractNumId: abstractId });
  // w:nsid identifies the definition across documents; any unique value will do.
  abs.appendChild(make('nsid', { val: (Math.floor(Math.random() * 0xefffffff) + 0x10000000).toString(16).toUpperCase() }));
  abs.appendChild(make('multiLevelType', { val: spec.multi ? 'multilevel' : 'hybridMultilevel' }));
  spec.levels.slice(0, LEVELS).forEach((s, i) => abs.appendChild(writeLevel(i, s)));
  // Every w:abstractNum comes before the first w:num (17.9.17).
  root.insertBefore(abs, childrenNamed(root, 'num')[0] ?? childrenNamed(root, 'numIdMacAtCleanup')[0] ?? null);
  return addInstance(doc, abstractId, null);
}

/** A new list instance of an abstract definition, optionally starting a level at a value. */
export function addInstance(doc: Document, abstractId: string, start: { ilvl: number; value: number } | null): string {
  const root = doc.documentElement;
  const numId = String(Math.max(0, ...ids(root, 'num', 'numId')) + 1);
  const num = make('num', { numId });
  num.appendChild(make('abstractNumId', { val: abstractId }));
  if (start) {
    const o = make('lvlOverride', { ilvl: String(start.ilvl) });
    o.appendChild(make('startOverride', { val: String(Math.max(0, Math.round(start.value))) }));
    num.appendChild(o);
  }
  root.insertBefore(num, childrenNamed(root, 'numIdMacAtCleanup')[0] ?? null);
  return numId;
}

export function abstractIdOf(doc: Document | null, numId: string): string | null {
  return attr(child(childrenNamed(doc?.documentElement, 'num').find((n) => attr(n, 'numId') === numId), 'abstractNumId'), 'val');
}

/** Same levels, ignoring nothing that shows: used to reuse a definition the document already has. */
export function sameList(a: ListSpec, b: ListSpec): boolean {
  return JSON.stringify(a.levels) === JSON.stringify(b.levels);
}

/**
 * Links list levels to paragraph styles both ways, as Word's "Link level to style": the level
 * names the style, and the style's paragraph properties carry the list and level (17.9.23).
 */
export function linkStyles(styles: Document, numId: string, spec: ListSpec) {
  const root = styles.documentElement;
  spec.levels.forEach((l, i) => {
    if (!l.style) return;
    const el = childrenNamed(root, 'style').find((s) => attr(s, 'styleId') === l.style);
    if (!el) return;
    let pPr = child(el, 'pPr');
    if (!pPr) {
      pPr = make('pPr');
      el.insertBefore(pPr, kids(el).find((c) => c.namespaceURI === W_NS && ['rPr', 'tblPr', 'trPr', 'tcPr', 'tblStylePr'].includes(c.localName)) ?? null);
    }
    child(pPr, 'numPr')?.remove();
    const numPr = make('numPr');
    numPr.appendChild(make('ilvl', { val: String(i) }));
    numPr.appendChild(make('numId', { val: numId }));
    // w:numPr follows keepNext, keepLines, pageBreakBefore, framePr and widowControl.
    const after = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl'];
    pPr.insertBefore(numPr, kids(pPr).find((c) => !after.includes(c.localName)) ?? null);
  });
}
