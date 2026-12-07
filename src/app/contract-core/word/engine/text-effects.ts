import { child, kids, make, W14_NS, W_NS } from './xml';
import { EffectKind } from './text-effects.enum';

export { EffectKind };

/**
 * Word 2010 text effects in w:rPr ([MS-DOCX] 2.6): w14:glow, w14:shadow and w14:textOutline (with
 * w14:textFill for hollow text), plus the legacy w:outline and w:shadow toggles. Presets build the
 * elements Word writes for its Text Effects gallery; the browser draws them with text-shadow and
 * -webkit-text-stroke.
 */
export interface TextEffects {
  outline: { color: string; width: number; hollow: boolean } | null;
  shadow: { x: number; y: number; blur: number; color: string } | null;
  glow: { radius: number; color: string } | null;
  /** Legacy w:emboss or w:imprint (engrave); absent when neither is on. */
  relief?: 'emboss' | 'imprint';
}

export enum EffectPreset {
  OutlineDark = 'outline-dark',
  OutlineBlue = 'outline-blue',
  Hollow = 'hollow',
  Shadow = 'shadow',
  ShadowSoft = 'shadow-soft',
  GlowBlue = 'glow-blue',
  GlowGold = 'glow-gold',
  Clear = 'clear',
}

const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
/** Order of the w14 run properties at the end of w:rPr. */
const W14_ORDER = [
  'glow',
  'shadow',
  'reflection',
  'textOutline',
  'textFill',
  'scene3d',
  'props3d',
  'ligatures',
  'numForm',
  'numSpacing',
  'stylisticSets',
  'cntxtAlts',
];
const EMU_PER_PX = 9525;
/** Office theme accent colours, for effects that name a scheme colour. */
const SCHEME: Record<string, string> = {
  accent1: '4472C4',
  accent2: 'ED7D31',
  accent3: 'A5A5A5',
  accent4: 'FFC000',
  accent5: '5B9BD5',
  accent6: '70AD47',
  tx1: '000000',
  bg1: 'FFFFFF',
  tx2: '44546A',
  bg2: 'E7E6E6',
};

function w14(name: string, attrs: Record<string, string> = {}, ...children: Element[]): Element {
  const el = make('x').ownerDocument.createElementNS(W14_NS, 'w14:' + name);
  for (const [k, v] of Object.entries(attrs)) el.setAttributeNS(W14_NS, 'w14:' + k, v);
  for (const c of children) el.appendChild(c);
  return el;
}

const rgb = (hex: string, transparency?: number) =>
  w14(
    'srgbClr',
    { val: hex },
    ...(transparency ? [w14('alpha', { val: String(transparency * 1000) })] : [])
  );

const outline = (hex: string, emu: number) =>
  w14(
    'textOutline',
    { w: String(emu), cap: 'flat', cmpd: 'sng', algn: 'ctr' },
    w14('solidFill', {}, rgb(hex)),
    w14('prstDash', { val: 'solid' }),
    w14('round')
  );

const shadow = (blur: number, dist: number, transparency: number) =>
  w14(
    'shadow',
    {
      blurRad: String(blur),
      dist: String(dist),
      dir: '2700000',
      sx: '100000',
      sy: '100000',
      kx: '0',
      ky: '0',
      algn: 'tl',
    },
    rgb('000000', transparency)
  );

const glow = (hex: string, rad: number) => w14('glow', { rad: String(rad) }, rgb(hex, 60));

/** The elements a preset sets: each kind it names is replaced, others stay; null removes that kind. */
export function presetEffects(
  preset: EffectPreset
): Partial<Record<EffectKind | 'textFill', Element | null>> {
  switch (preset) {
    case EffectPreset.OutlineDark:
      return { textOutline: outline('1F1F1F', 9525) };
    case EffectPreset.OutlineBlue:
      return { textOutline: outline('2F5496', 12700) };
    case EffectPreset.Hollow:
      return { textOutline: outline('2F5496', 9525), textFill: w14('textFill', {}, w14('noFill')) };
    case EffectPreset.Shadow:
      return { shadow: shadow(38100, 19050, 60) };
    case EffectPreset.ShadowSoft:
      return { shadow: shadow(63500, 38100, 75) };
    case EffectPreset.GlowBlue:
      return { glow: glow('4472C4', 63500) };
    case EffectPreset.GlowGold:
      return { glow: glow('FFC000', 63500) };
    case EffectPreset.Clear:
      return { glow: null, shadow: null, textOutline: null, textFill: null };
  }
}

/** A copy of w:rPr with one w14 property replaced or removed, in its schema place. */
export function withW14(rPr: Element | null, name: string, value: Element | null): Element | null {
  const copy = rPr ? (rPr.cloneNode(true) as Element) : make('rPr');
  for (const c of kids(copy))
    if (c.namespaceURI === W14_NS && c.localName === name) copy.removeChild(c);
  if (value) {
    const rank = W14_ORDER.indexOf(name);
    const before =
      kids(copy).find(
        c =>
          (c.namespaceURI === W14_NS && W14_ORDER.indexOf(c.localName) > rank) ||
          (c.namespaceURI === W_NS && c.localName === 'rPrChange')
      ) ?? null;
    copy.insertBefore(value, before);
  }
  return copy.children.length || copy.attributes.length ? copy : null;
}

/** Applies a preset to w:rPr; Clear also drops the legacy w:outline and w:shadow toggles. */
export function applyEffectPreset(rPr: Element | null, preset: EffectPreset): Element | null {
  let out = rPr;
  for (const [name, el] of Object.entries(presetEffects(preset)))
    out = withW14(out, name, el ? (el.cloneNode(true) as Element) : null);
  if (preset === EffectPreset.Clear && out) {
    out = out.cloneNode(true) as Element;
    for (const n of ['outline', 'shadow']) child(out, n)?.remove();
    if (!out.children.length && !out.attributes.length) out = null;
  }
  return out;
}

function w14Attr(el: Element | null | undefined, name: string): number | null {
  const v = el?.getAttributeNS(W14_NS, name);
  const n = v ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** The colour of an effect element as CSS rgba(), from w14:srgbClr or w14:schemeClr and w14:alpha (transparency). */
function effectColor(el: Element | null | undefined, fallback = '000000'): string {
  const fill = el ? kids(el).find(c => c.localName === 'solidFill') : undefined;
  const clr = kids(fill ?? el).find(
    c => c.namespaceURI === W14_NS && (c.localName === 'srgbClr' || c.localName === 'schemeClr')
  );
  const val = clr?.getAttributeNS(W14_NS, 'val') ?? '';
  const hex =
    clr?.localName === 'schemeClr'
      ? (SCHEME[val] ?? fallback)
      : /^[0-9A-Fa-f]{6}$/.test(val)
        ? val
        : fallback;
  const alpha = w14Attr(
    kids(clr).find(c => c.localName === 'alpha'),
    'val'
  );
  const opacity = alpha === null ? 1 : Math.max(0, Math.min(1, 1 - alpha / 100000));
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${+opacity.toFixed(3)})`;
}

/** Resolved effects from the w14 elements and legacy toggles of a run's style chain. */
export function readEffects(e: {
  glow?: Element;
  shadow14?: Element;
  textOutline?: Element;
  textFill?: Element;
  outline?: boolean;
  shadow?: boolean;
  emboss?: boolean;
  imprint?: boolean;
}): TextEffects | null {
  const hollow = !!e.textFill && kids(e.textFill).some(c => c.localName === 'noFill');
  let out: TextEffects['outline'] = null;
  if (e.textOutline && !kids(e.textOutline).some(c => c.localName === 'noFill')) {
    out = {
      color: effectColor(e.textOutline),
      width: Math.max(0.5, (w14Attr(e.textOutline, 'w') ?? 9525) / EMU_PER_PX),
      hollow,
    };
  } else if (e.outline) out = { color: 'currentColor', width: 0.75, hollow: true };
  let sh: TextEffects['shadow'] = null;
  if (e.shadow14) {
    const dist = (w14Attr(e.shadow14, 'dist') ?? 0) / EMU_PER_PX;
    const dir = ((w14Attr(e.shadow14, 'dir') ?? 0) / 60000) * (Math.PI / 180);
    sh = {
      x: +(dist * Math.cos(dir)).toFixed(2),
      y: +(dist * Math.sin(dir)).toFixed(2),
      blur: (w14Attr(e.shadow14, 'blurRad') ?? 0) / EMU_PER_PX,
      color: effectColor(e.shadow14),
    };
  } else if (e.shadow) sh = { x: 1, y: 1, blur: 0, color: 'rgba(0,0,0,0.5)' };
  const gl = e.glow
    ? { radius: (w14Attr(e.glow, 'rad') ?? 0) / EMU_PER_PX, color: effectColor(e.glow, '4472C4') }
    : null;
  const relief = e.emboss ? 'emboss' : e.imprint ? 'imprint' : null;
  if (!out && !sh && !gl && !relief) return null;
  const fx: TextEffects = { outline: out, shadow: sh, glow: gl };
  if (relief) fx.relief = relief;
  return fx;
}

/** Transparency in percent of a solid w14:textFill, or 0. */
export function fillTransparency(textFill: Element | null | undefined): number {
  const solid = textFill ? kids(textFill).find(c => c.localName === 'solidFill') : undefined;
  const clr = kids(solid).find(c => c.namespaceURI === W14_NS);
  const alpha = w14Attr(
    kids(clr).find(c => c.localName === 'alpha'),
    'val'
  );
  return alpha ? Math.max(0, Math.min(100, Math.round(alpha / 1000))) : 0;
}

/** A solid w14:textFill of a colour with a transparency in percent. */
export function solidTextFill(hex: string, transparency: number): Element {
  return w14('textFill', {}, w14('solidFill', {}, rgb(hex, transparency)));
}

/** CSS for a run's effects. */
export function effectsCss(fx: TextEffects | null | undefined): string {
  if (!fx) return '';
  let css = '';
  if (fx.outline) {
    css += `-webkit-text-stroke:${fx.outline.width}px ${fx.outline.color};paint-order:stroke fill;`;
    if (fx.outline.hollow) css += '-webkit-text-fill-color:transparent;';
  }
  const shadows: string[] = [];
  if (fx.relief === 'emboss')
    shadows.push('-1px -1px 0 rgba(255,255,255,0.8)', '1px 1px 0 rgba(0,0,0,0.35)');
  if (fx.relief === 'imprint')
    shadows.push('-1px -1px 0 rgba(0,0,0,0.35)', '1px 1px 0 rgba(255,255,255,0.8)');
  if (fx.glow) {
    const r = Math.max(1, fx.glow.radius);
    shadows.push(`0 0 ${r}px ${fx.glow.color}`, `0 0 ${r / 2}px ${fx.glow.color}`);
  }
  if (fx.shadow)
    shadows.push(`${fx.shadow.x}px ${fx.shadow.y}px ${fx.shadow.blur}px ${fx.shadow.color}`);
  if (shadows.length) css += `text-shadow:${shadows.join(',')};`;
  return css;
}

function hasW14Elements(root: Element): boolean {
  return root.getElementsByTagNameNS(W14_NS, '*').length > 0;
}

/**
 * Declares w14 on a part's root and lists it in mc:Ignorable, so consumers before Word 2010 skip
 * the effects instead of rejecting the file.
 */
export function declareW14(root: Element) {
  if (!hasW14Elements(root)) return;
  if (root.lookupNamespaceURI('w14') !== W14_NS) root.setAttributeNS(XMLNS, 'xmlns:w14', W14_NS);
  if (root.lookupNamespaceURI('mc') !== MC_NS) root.setAttributeNS(XMLNS, 'xmlns:mc', MC_NS);
  const ignorable = (root.getAttributeNS(MC_NS, 'Ignorable') ?? '').split(/\s+/).filter(Boolean);
  if (!ignorable.includes('w14'))
    root.setAttributeNS(MC_NS, 'mc:Ignorable', [...ignorable, 'w14'].join(' '));
}
