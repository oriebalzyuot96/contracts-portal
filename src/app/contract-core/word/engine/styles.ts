import { attr, child, childrenNamed } from './xml';
import { fontName, hexColor } from './safe';
import { fillTransparency, readEffects } from './text-effects';
import { mergeParaAttrs, readParaAttrs, readRunAttrs } from './style-attrs';
import type { ParaAttrs, RunAttrs, RunStyle, StyleDef } from './styles.types';

export type { Border, BorderSet, TabStop, ParaAttrs, RunStyle, StyleDef } from './styles.types';
export { mergeParaAttrs, readBorder, readParaAttrs, readShade } from './style-attrs';

const HIGHLIGHT: Record<string, string> = {
  black: '#000000',
  blue: '#0000ff',
  cyan: '#00ffff',
  green: '#00ff00',
  magenta: '#ff00ff',
  red: '#ff0000',
  yellow: '#ffff00',
  white: '#ffffff',
  darkBlue: '#000080',
  darkCyan: '#008080',
  darkGreen: '#008000',
  darkMagenta: '#800080',
  darkRed: '#800000',
  darkYellow: '#808000',
  darkGray: '#808080',
  lightGray: '#c0c0c0',
};

/** Built-in styles offered before the document defines them (id, XML name); they are added when first used. */
export const LATENT: readonly [string, string][] = [
  ['Heading1', 'heading 1'],
  ['Heading2', 'heading 2'],
  ['Heading3', 'heading 3'],
  ['Title', 'Title'],
];

/** Values cached per property element, plus one for no element. */
interface ByElement<T> {
  byEl: WeakMap<Element, T>;
  none?: T;
}

/** Toggle properties combine across style levels with XOR (17.7.3); direct formatting replaces them. */
const TOGGLES = ['b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'vanish'] as const;

const xmlWriter = new XMLSerializer();
const serialize = (el: Element): string => xmlWriter.serializeToString(el);

function styleText(s: StyleDef): string {
  const els = [s.pPr, s.rPr, s.tblPr, s.tcPr, ...s.conditional.values()];
  return [s.id, s.type, s.basedOn, s.link, ...els.map(e => (e ? serialize(e) : ''))].join('~');
}

/** Two 32-bit hashes of the text and its length; only used to tell definitions apart, never as an identity. */
function hashText(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b + c, 0x5bd1e995) ^ (b >>> 15);
  }
  return `${text.length.toString(36)}.${a.toString(16)}.${(b >>> 0).toString(16)}`;
}

export class StyleSheet {
  readonly styles = new Map<string, StyleDef>();
  private defaultsRun: RunAttrs = {};
  private defaultsPara: ParaAttrs = {};
  private defaultParaStyle: string | null = null;
  private themeMajor = { latin: '', cs: '' };
  private themeMinor = { latin: '', cs: '' };
  private paraCache = new WeakMap<Element, ParaAttrs>();
  private noPPr: ParaAttrs | null = null;
  private runCache = new Map<string, WeakMap<Element, RunStyle>>();
  private runCacheEmpty = new Map<string, RunStyle>();
  /** One RunStyle object per distinct formatting, so runs with equal formatting compare equal by identity. */
  private runInterned = new Map<string, RunStyle>();
  private tableParaCache = new Map<string, ByElement<ParaAttrs>>();
  private styleOnlyCache = new Map<string | null, ParaAttrs>();
  private plainRunCache = new Map<string | null, ByElement<RunStyle>>();
  private pStyleIds = new WeakMap<Element, string | null>();
  private chains = new Map<string | null, StyleDef[]>();
  private styleParaAttrs = new WeakMap<Element, ParaAttrs>();
  private styleRunAttrs = new WeakMap<Element, RunAttrs>();
  private runLayers = new Map<string | null, RunAttrs>();
  private tableRunLayers = new Map<string, RunAttrs>();
  private paraStyleList: StyleDef[] | null = null;
  /** The document's default run properties (w:docDefaults/w:rPrDefault/w:rPr), as written. */
  defaultRunProps: Element | null = null;
  private defaultParaProps: Element | null = null;
  private commonMemo: string | null = null;
  private chainSigs = new Map<string | null, string>();

  constructor(stylesDoc: Document | null, themeDoc: Document | null) {
    if (themeDoc) this.readTheme(themeDoc);
    const root = stylesDoc?.documentElement;
    if (!root) return;
    const defaults = child(root, 'docDefaults');
    this.defaultRunProps = child(child(defaults, 'rPrDefault'), 'rPr');
    this.defaultsRun = readRunAttrs(this.defaultRunProps);
    this.defaultParaProps = child(child(defaults, 'pPrDefault'), 'pPr');
    this.defaultsPara = readParaAttrs(this.defaultParaProps);
    for (const s of childrenNamed(root, 'style')) {
      const id = attr(s, 'styleId');
      if (!id) continue;
      const def: StyleDef = {
        id,
        type: attr(s, 'type') ?? 'paragraph',
        name: attr(child(s, 'name'), 'val') ?? id,
        basedOn: attr(child(s, 'basedOn'), 'val'),
        next: attr(child(s, 'next'), 'val'),
        link: attr(child(s, 'link'), 'val'),
        isDefault: ['1', 'true', 'on'].includes(attr(s, 'default') ?? ''),
        pPr: child(s, 'pPr'),
        rPr: child(s, 'rPr'),
        tblPr: child(s, 'tblPr'),
        tcPr: child(s, 'tcPr'),
        conditional: new Map(childrenNamed(s, 'tblStylePr').map(c => [attr(c, 'type') ?? '', c])),
      };
      this.styles.set(id, def);
      if (def.isDefault && def.type === 'paragraph') this.defaultParaStyle = id;
    }
  }

  /**
   * What a paragraph's layout reads from the style definitions that are not shared by every paragraph: the
   * definitions of its paragraph style and the ones it is based on. A text of equal content for equal definitions.
   */
  styleSig(id: string | null): string {
    let sig = this.chainSigs.get(id);
    if (sig === undefined) {
      sig = this.chain(id)
        .map(s => styleText(s))
        .join('|');
      this.chainSigs.set(id, (sig = hashText(sig)));
    }
    return sig;
  }

  /**
   * What every paragraph's layout reads from the definitions: the document defaults, the theme fonts and all styles
   * that are not paragraph styles (character, table and numbering ones, which runs and tables resolve on their own).
   */
  commonSig(): string {
    if (this.commonMemo === null) {
      const parts = [
        this.defaultRunProps ? serialize(this.defaultRunProps) : '',
        this.defaultParaProps ? serialize(this.defaultParaProps) : '',
        JSON.stringify([this.themeMajor, this.themeMinor, this.defaultParaStyle]),
      ];
      for (const s of this.styles.values()) if (s.type !== 'paragraph') parts.push(styleText(s));
      this.commonMemo = hashText(parts.join('|'));
    }
    return this.commonMemo;
  }

  paragraphStyles(): StyleDef[] {
    this.paraStyleList ??= [...this.styles.values()].filter(s => s.type === 'paragraph');
    return [...this.paraStyleList];
  }

  private readTheme(theme: Document) {
    const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    const scheme = theme.getElementsByTagNameNS(A, 'fontScheme')[0];
    if (!scheme) return;
    const read = (name: string) => {
      const f = scheme.getElementsByTagNameNS(A, name)[0];
      const latin = f?.getElementsByTagNameNS(A, 'latin')[0]?.getAttribute('typeface') ?? '';
      let cs = f?.getElementsByTagNameNS(A, 'cs')[0]?.getAttribute('typeface') ?? '';
      for (const x of Array.from(f?.getElementsByTagNameNS(A, 'font') ?? [])) {
        if (x.getAttribute('script') === 'Arab') cs = x.getAttribute('typeface') ?? cs;
      }
      return { latin, cs };
    };
    this.themeMajor = read('majorFont');
    this.themeMinor = read('minorFont');
  }

  private themeFont(name: string | undefined): string | undefined {
    if (!name) return undefined;
    const t = name.startsWith('major') ? this.themeMajor : this.themeMinor;
    const f = /Bidi$/.test(name) ? t.cs : t.latin;
    return f || undefined;
  }

  /*
   * A sheet is rebuilt whenever the definitions change and property elements are never edited in
   * place, so chains and the attributes read from style elements are remembered per sheet.
   */
  private chain(id: string | null): StyleDef[] {
    let out = this.chains.get(id);
    if (out) return out;
    out = [];
    const seen = new Set<string>();
    for (let s = id ? this.styles.get(id) : undefined; s && !seen.has(s.id); ) {
      seen.add(s.id);
      out.push(s);
      s = s.basedOn ? this.styles.get(s.basedOn) : undefined;
    }
    out.reverse();
    this.chains.set(id, out);
    return out;
  }

  private styleParas(el: Element | null): ParaAttrs {
    if (!el) return EMPTY_PARA;
    let a = this.styleParaAttrs.get(el);
    if (!a) this.styleParaAttrs.set(el, (a = readParaAttrs(el)));
    return a;
  }

  private styleRuns(el: Element | null): RunAttrs {
    if (!el) return EMPTY_RUN;
    let a = this.styleRunAttrs.get(el);
    if (!a) this.styleRunAttrs.set(el, (a = defined(readRunAttrs(el))));
    return a;
  }

  paragraphStyleId(pPr: Element | null): string | null {
    if (!pPr) return this.defaultParaStyle;
    let id = this.pStyleIds.get(pPr);
    if (id === undefined) {
      id = attr(child(pPr, 'pStyle'), 'val') ?? this.defaultParaStyle;
      this.pStyleIds.set(pPr, id);
    }
    return id;
  }

  /** Effective attributes: defaults, table style, paragraph style chain, direct. */
  para(pPr: Element | null, tableStyle: string | null = null, cond: string[] = []): ParaAttrs {
    if (!tableStyle) {
      if (pPr) {
        const hit = this.paraCache.get(pPr);
        if (hit) return hit;
      } else if (this.noPPr) return this.noPPr;
    }
    const tableKey = tableStyle ? `${tableStyle}|${cond.join()}` : '';
    let slot = tableStyle ? this.tableParaCache.get(tableKey) : undefined;
    if (slot) {
      const hit = pPr ? slot.byEl.get(pPr) : slot.none;
      if (hit) return hit;
    }
    let a: ParaAttrs = { widowControl: true, ...this.defaultsPara };
    for (const s of this.chain(tableStyle)) {
      a = mergeParaAttrs(a, this.styleParas(s.pPr));
      for (const c of cond)
        a = mergeParaAttrs(a, this.styleParas(child(s.conditional.get(c), 'pPr')));
    }
    for (const s of this.chain(this.paragraphStyleId(pPr))) {
      a = mergeParaAttrs(a, this.styleParas(s.pPr));
    }
    a = mergeParaAttrs(a, readParaAttrs(pPr));
    if (!tableStyle) {
      if (pPr) this.paraCache.set(pPr, a);
      else this.noPPr = a;
    } else {
      if (!slot) this.tableParaCache.set(tableKey, (slot = { byEl: new WeakMap() }));
      if (pPr) slot.byEl.set(pPr, a);
      else slot.none = a;
    }
    return a;
  }

  /** Paragraph attributes that come from the style chain only, without direct formatting. Shared: do not change it. */
  styleOnlyPara(pPr: Element | null): ParaAttrs {
    const id = this.paragraphStyleId(pPr);
    let a = this.styleOnlyCache.get(id);
    if (a) return a;
    a = { widowControl: true, ...this.defaultsPara };
    for (const s of this.chain(id)) {
      a = mergeParaAttrs(a, this.styleParas(s.pPr));
    }
    this.styleOnlyCache.set(id, a);
    return a;
  }

  run(
    rPr: Element | null,
    pPr: Element | null,
    tableStyle: string | null = null,
    cond: string[] = []
  ): RunStyle {
    const pid = this.paragraphStyleId(pPr);
    if (!tableStyle && !cond.length) {
      let slot = this.plainRunCache.get(pid);
      const hit = slot && (rPr ? slot.byEl.get(rPr) : slot.none);
      if (hit) return hit;
      const result = this.internRun(this.computeRun(rPr, pid, tableStyle, cond));
      if (!slot) this.plainRunCache.set(pid, (slot = { byEl: new WeakMap() }));
      if (rPr) slot.byEl.set(rPr, result);
      else slot.none = result;
      return result;
    }
    const cacheKey =`${pid}|${tableStyle}|${cond.join()}`;
    if (rPr) {
      const hit = this.runCache.get(cacheKey)?.get(rPr);
      if (hit) return hit;
    } else {
      const hit = this.runCacheEmpty.get(cacheKey);
      if (hit) return hit;
    }
    const result = this.internRun(this.computeRun(rPr, pid, tableStyle, cond));
    if (rPr) {
      let m = this.runCache.get(cacheKey);
      if (!m) this.runCache.set(cacheKey, (m = new WeakMap()));
      m.set(rPr, result);
    } else this.runCacheEmpty.set(cacheKey, result);
    return result;
  }

  private internRun(style: RunStyle): RunStyle {
    const key = JSON.stringify(style);
    const known = this.runInterned.get(key);
    if (known) return known;
    this.runInterned.set(key, style);
    return style;
  }

  private runLayer(id: string | null): RunAttrs {
    let a = this.runLayers.get(id);
    if (a) return a;
    a = {};
    for (const s of this.chain(id)) a = { ...a, ...this.styleRuns(s.rPr) };
    this.runLayers.set(id, a);
    return a;
  }

  private tableRunLayer(tableStyle: string | null, cond: string[]): RunAttrs {
    const key = `${tableStyle}|${cond.join()}`;
    let tbl = this.tableRunLayers.get(key);
    if (tbl) return tbl;
    tbl = this.runLayer(tableStyle);
    for (const s of this.chain(tableStyle)) {
      for (const c of cond) tbl = { ...tbl, ...this.styleRuns(child(s.conditional.get(c), 'rPr')) };
    }
    this.tableRunLayers.set(key, tbl);
    return tbl;
  }

  private computeRun(
    rPr: Element | null,
    pStyle: string | null,
    tableStyle: string | null,
    cond: string[]
  ): RunStyle {
    const tbl = this.tableRunLayer(tableStyle, cond);
    const para = this.runLayer(pStyle);
    const char = this.runLayer(attr(child(rPr, 'rStyle'), 'val'));
    const direct = readRunAttrs(rPr);
    const a: RunAttrs = {
      ...defined(this.defaultsRun),
      ...tbl,
      ...para,
      ...char,
      ...defined(direct),
    };
    for (const k of TOGGLES) {
      if (direct[k] !== undefined) continue;
      const styled = (!!para[k] !== !!char[k]) !== !!tbl[k];
      a[k] = styled || !!this.defaultsRun[k];
    }
    const font = fontName(a.ascii ?? a.hAnsi ?? this.themeFont(a.asciiTheme));
    const fontCs = fontName(a.cs ?? this.themeFont(a.csTheme));
    const size = (a.sz ?? 20) / 2;
    const color = hexColor(a.color);
    const highlight =
      a.highlight && a.highlight !== 'none'
        ? Object.hasOwn(HIGHLIGHT, a.highlight)
          ? HIGHLIGHT[a.highlight]
          : null
        : null;
    const u = a.u && a.u !== 'none' ? a.u : null;
    return {
      font,
      fontCs,
      size,
      sizeCs: a.szCs !== undefined ? a.szCs / 2 : size,
      bold: !!a.b,
      boldCs: !!a.bCs,
      italic: !!a.i,
      italicCs: !!a.iCs,
      underline: u,
      underlineColor: hexColor(a.uColor),
      strike: !!a.strike,
      dstrike: !!a.dstrike,
      color,
      background: highlight ?? a.shade ?? null,
      vertAlign: a.vertAlign ?? null,
      caps: !!a.caps,
      smallCaps: !!a.smallCaps,
      rtl: !!a.rtl,
      cs: !!a.csFlag,
      letterSpacing: (a.spacing ?? 0) / 15,
      effects: readEffects(a) ?? undefined,
      ...characterExtras(a),
    };
  }

  /** Table-level properties of a style chain, nearest last. */
  tableStyleChain(id: string | null): StyleDef[] {
    return this.chain(id);
  }
}

const EMPTY_PARA: ParaAttrs = Object.freeze({});
const EMPTY_RUN: RunAttrs = Object.freeze({});
function characterExtras(a: RunAttrs): Partial<RunStyle> {
  const out: Partial<RunStyle> = {};
  if (a.vanish) out.hidden = true;
  const tag = a.rtl || a.csFlag ? (a.langCs ?? a.lang) : a.lang;
  if (a.noProof || (tag && !/^(en|ar)(-|$)/i.test(tag))) out.noProof = true;
  if (a.w && a.w !== 100) out.scale = Math.max(1, Math.min(600, a.w));
  if (a.position) out.raise = a.position;
  if (a.kern) out.kern = a.kern;
  if (a.bdr) out.border = hexColor(a.bdr) ?? 'currentColor';
  if (a.shade) out.shade = a.shade;
  const transparency = fillTransparency(a.textFill);
  if (transparency) out.transparency = transparency;
  return out;
}

function defined<T extends object>(o: T): T {
  const out = {} as T;
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] !== undefined) out[k] = o[k];
  return out;
}
