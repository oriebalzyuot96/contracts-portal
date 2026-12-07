import { Block, Paragraph, walkParagraphs } from './model';
import { attr, child, childrenNamed, numAttr } from './xml';
import { ParaAttrs, readParaAttrs, StyleSheet } from './styles';

export interface Level {
  start: number;
  numFmt: string;
  lvlText: string;
  suff: string;
  jc: string;
  pPr: ParaAttrs;
  rPr: Element | null;
  isLgl: boolean;
  /** w:lvlRestart: the 1-based level after which this one restarts; 0 never; null after the level above. */
  restart: number | null;
  /** w:pStyle: the paragraph style linked to this level. */
  pStyle: string | null;
}

export interface ListLabel {
  text: string;
  suff: string;
  rPr: Element | null;
  indent: ParaAttrs;
  numFmt: string;
}

const ABJAD = 'أبجدهوزحطيكلمنسعفصقرشتثخذضظغ';
const ALPHA = 'أبتثجحخدذرزسشصضطظعغفقكلمنهوي';

function roman(n: number): string {
  if (n <= 0 || n >= 4000) return String(n);
  const table: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let s = '';
  for (const [v, r] of table) while (n >= v) (s += r), (n -= v);
  return s;
}

function letters(n: number, alphabet: string): string {
  if (n <= 0) return String(n);
  const c = alphabet[(n - 1) % alphabet.length];
  return c.repeat(Math.floor((n - 1) / alphabet.length) + 1);
}

/** Number formats of ST_NumberFormat that contracts realistically use; others render as decimal. */
export function formatNumber(n: number, fmt: string): string {
  switch (fmt) {
    case 'lowerLetter':
      return letters(n, 'abcdefghijklmnopqrstuvwxyz');
    case 'upperLetter':
      return letters(n, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    case 'lowerRoman':
      return roman(n).toLowerCase();
    case 'upperRoman':
      return roman(n);
    case 'arabicAbjad':
      return letters(n, ABJAD);
    case 'arabicAlpha':
      return letters(n, ALPHA);
    case 'hindiNumbers':
      return String(n).replace(/\d/g, (d) => String.fromCharCode(0x0660 + +d));
    case 'decimalZero':
      return n < 10 ? '0' + n : String(n);
    case 'none':
      return '';
    default:
      return String(n);
  }
}

export class Numbering {
  private abstracts = new Map<string, { levels: Map<number, Level>; numStyleLink: string | null }>();
  private nums = new Map<string, { abstractId: string; overrides: Map<number, Partial<Level>> }>();
  /** Merged levels; a Numbering is rebuilt whenever its definitions change, so these never go stale. */
  private levels = new Map<string, (Level | null | undefined)[]>();
  private texts = new WeakMap<Level, (string | number)[]>();

  constructor(doc: Document | null) {
    const root = doc?.documentElement;
    if (!root) return;
    for (const a of childrenNamed(root, 'abstractNum')) {
      const levels = new Map<number, Level>();
      for (const l of childrenNamed(a, 'lvl')) levels.set(numAttr(l, 'ilvl') ?? 0, readLevel(l));
      this.abstracts.set(attr(a, 'abstractNumId') ?? '', {
        levels,
        numStyleLink: attr(child(a, 'numStyleLink'), 'val'),
      });
    }
    for (const n of childrenNamed(root, 'num')) {
      const overrides = new Map<number, Partial<Level>>();
      for (const o of childrenNamed(n, 'lvlOverride')) {
        const i = numAttr(o, 'ilvl') ?? 0;
        const lvl = child(o, 'lvl');
        const partial: Partial<Level> = lvl ? readLevel(lvl) : {};
        const start = numAttr(child(o, 'startOverride'), 'val');
        if (start !== null) partial.start = start;
        overrides.set(i, partial);
      }
      this.nums.set(attr(n, 'numId') ?? '', {
        abstractId: attr(child(n, 'abstractNumId'), 'val') ?? '',
        overrides,
      });
    }
  }

  level(numId: string, ilvl: number): Level | null {
    let row = this.levels.get(numId);
    if (!row) this.levels.set(numId, (row = []));
    let l = row[ilvl];
    if (l === undefined) row[ilvl] = l = this.mergeLevel(numId, ilvl);
    return l;
  }

  /** The level text split into literal parts and 0-based level references. */
  private textParts(lvl: Level): (string | number)[] {
    let parts = this.texts.get(lvl);
    if (parts) return parts;
    parts = [];
    const re = /%(\d)/g;
    let last = 0;
    for (let m = re.exec(lvl.lvlText); m; m = re.exec(lvl.lvlText)) {
      if (m.index > last) parts.push(lvl.lvlText.slice(last, m.index));
      parts.push(+m[1] - 1);
      last = m.index + m[0].length;
    }
    if (last < lvl.lvlText.length) parts.push(lvl.lvlText.slice(last));
    this.texts.set(lvl, parts);
    return parts;
  }

  private mergeLevel(numId: string, ilvl: number): Level | null {
    const num = this.nums.get(numId);
    if (!num) return null;
    const base = this.abstracts.get(num.abstractId)?.levels.get(ilvl);
    const over = num.overrides.get(ilvl);
    if (!base && !over) return null;
    return { ...(base as Level), ...over };
  }

  /** The abstract definition a list instance uses. */
  abstractOf(numId: string): string | null {
    return this.nums.get(numId)?.abstractId ?? null;
  }

  /**
   * The first definition the toolbar list buttons can reuse: a bullet with a visible mark, or plain
   * "1." numbering. A definition linked to a heading style, a blank bullet or another digit set
   * (full-width, Arabic-Indic, letters) would give the new list the wrong mark, so it is skipped.
   */
  findNum(kind: 'bullet' | 'number'): string | null {
    for (const [id] of this.nums) {
      const l = this.level(id, 0);
      if (!l || l.pStyle) continue;
      const usable =
        kind === 'bullet'
          ? l.numFmt === 'bullet' && !!l.lvlText.trim()
          : l.numFmt === 'decimal' && l.lvlText.includes('%1');
      if (usable) return id;
    }
    return null;
  }

  /** Runs the list counters over a document in order (17.9). */
  computeLabels(blocks: Block[], styles: StyleSheet): Map<Paragraph, ListLabel> {
    const out = new Map<Paragraph, ListLabel>();
    const counters = new Map<string, (number | undefined)[]>();
    const started = new Map<string, Set<number>>();
    for (const p of walkParagraphs(blocks)) {
      const a = styles.para(p.pPr);
      if (!a.numId || a.numId === '0') continue;
      const ilvl = a.ilvl ?? 0;
      const lvl = this.level(a.numId, ilvl);
      if (!lvl) continue;
      const num = this.nums.get(a.numId)!;
      // Numbers sharing an abstract definition share counters, unless a start override applies.
      const key = num.abstractId;
      let c = counters.get(key);
      if (!c) counters.set(key, (c = []));
      let seen = started.get(a.numId);
      if (!seen) started.set(a.numId, (seen = new Set()));
      const overridden = num.overrides.get(ilvl)?.start !== undefined && !seen.has(ilvl);
      seen.add(ilvl);
      if (c[ilvl] === undefined || overridden) c[ilvl] = lvl.start;
      else c[ilvl]++;
      // Deeper levels restart after their w:lvlRestart level, by default after any level above them.
      for (let j = ilvl + 1; j < c.length; j++) {
        if (ilvl < (this.level(a.numId, j)?.restart ?? j)) c[j] = undefined;
      }
      let text = '';
      for (const part of this.textParts(lvl)) {
        if (typeof part === 'string') {
          text += part;
          continue;
        }
        const l = this.level(a.numId, part);
        const v = c[part] ?? l?.start ?? 1;
        text += formatNumber(v, lvl.isLgl ? 'decimal' : (l?.numFmt ?? 'decimal'));
      }
      out.set(p, { text, suff: lvl.suff, rPr: lvl.rPr, indent: lvl.pPr, numFmt: lvl.numFmt });
    }
    return out;
  }
}

function readLevel(l: Element): Level {
  return {
    start: numAttr(child(l, 'start'), 'val') ?? 1,
    numFmt: attr(child(l, 'numFmt'), 'val') ?? 'decimal',
    lvlText: attr(child(l, 'lvlText'), 'val') ?? '',
    suff: attr(child(l, 'suff'), 'val') ?? 'tab',
    jc: attr(child(l, 'lvlJc'), 'val') ?? 'left',
    pPr: readParaAttrs(child(l, 'pPr')),
    rPr: child(l, 'rPr'),
    isLgl: !!child(l, 'isLgl'),
    restart: numAttr(child(l, 'lvlRestart'), 'val'),
    pStyle: attr(child(l, 'pStyle'), 'val'),
  };
}
