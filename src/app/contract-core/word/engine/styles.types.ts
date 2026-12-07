import type { TextEffects } from './text-effects';
/** Resolved paragraph and run properties, and the style definitions they come from. */
export interface Border {
  style: string;
  /** Eighths of a point. */
  size: number;
  color: string;
  space: number;
}
export type BorderSet = Partial<
  Record<'top' | 'bottom' | 'left' | 'right' | 'between' | 'diagDown' | 'diagUp', Border>
>;

export interface TabStop {
  pos: number;
  val: string;
  leader: string;
}

/** Sparse paragraph properties, in twips where a length applies. */
export interface ParaAttrs {
  jc?: string;
  bidi?: boolean;
  left?: number;
  right?: number;
  firstLine?: number;
  hanging?: number;
  before?: number;
  after?: number;
  line?: number;
  lineRule?: string;
  keepNext?: boolean;
  keepLines?: boolean;
  pageBreakBefore?: boolean;
  widowControl?: boolean;
  contextualSpacing?: boolean;
  numId?: string;
  ilvl?: number;
  outlineLvl?: number;
  dropCap?: boolean;
  /** The drop cap stands in the margin (dropCap="margin") instead of in the text. */
  dropCapMargin?: boolean;
  /** Gap between a drop cap and the text, in twips (framePr hSpace). */
  dropCapGap?: number;
  /** w:framePr of a positioned text frame (not a drop cap). */
  frame?: Element;
  noLineNumbers?: boolean;
  noHyphens?: boolean;
  tabs?: TabStop[];
  borders?: BorderSet;
  shade?: string;
}

export interface RunAttrs {
  ascii?: string;
  hAnsi?: string;
  cs?: string;
  asciiTheme?: string;
  csTheme?: string;
  sz?: number;
  szCs?: number;
  b?: boolean;
  bCs?: boolean;
  i?: boolean;
  iCs?: boolean;
  caps?: boolean;
  smallCaps?: boolean;
  strike?: boolean;
  dstrike?: boolean;
  vanish?: boolean;
  /** Language of the text (w:lang w:val) and of its complex script (w:bidi), and w:noProof. */
  lang?: string;
  langCs?: string;
  noProof?: boolean;
  u?: string;
  uColor?: string;
  color?: string;
  highlight?: string;
  shade?: string;
  vertAlign?: string;
  rtl?: boolean;
  csFlag?: boolean;
  spacing?: number;
  /** Character scale in percent (w:w). */
  w?: number;
  /** Kerning threshold in half-points (w:kern). */
  kern?: number;
  /** Raised (positive) or lowered text in half-points (w:position). */
  position?: number;
  /** Colour of the character border (w:bdr): a hex value or 'auto'. */
  bdr?: string;
  emboss?: boolean;
  imprint?: boolean;
  outline?: boolean;
  shadow?: boolean;
  glow?: Element;
  shadow14?: Element;
  textOutline?: Element;
  textFill?: Element;
}

export interface RunStyle {
  font: string;
  fontCs: string;
  size: number;
  sizeCs: number;
  bold: boolean;
  boldCs: boolean;
  italic: boolean;
  italicCs: boolean;
  underline: string | null;
  underlineColor: string | null;
  strike: boolean;
  dstrike: boolean;
  color: string | null;
  background: string | null;
  vertAlign: string | null;
  caps: boolean;
  smallCaps: boolean;
  rtl: boolean;
  cs: boolean;
  letterSpacing: number;
  /** Text effects (outline, shadow, glow, emboss, engrave); absent when the run has none. */
  effects?: TextEffects | null;
  /** The rarer character properties below are present only when the run sets them. */
  hidden?: boolean;
  /** Character scale in percent (w:w). */
  scale?: number;
  /** Raised (positive) or lowered text in half-points (w:position). */
  raise?: number;
  /** Kerning threshold in half-points (w:kern). */
  kern?: number;
  /** CSS colour of the character border (w:bdr). */
  border?: string;
  /** Run shading without the highlight (w:shd fill). */
  shade?: string;
  /** Transparency of the text in percent (w14:textFill). */
  transparency?: number;
  /** Not checked for spelling and not hyphenated: marked so (w:noProof) or in a language with no dictionary here. */
  noProof?: boolean;
}

export interface StyleDef {
  id: string;
  type: string;
  name: string;
  basedOn: string | null;
  next: string | null;
  link: string | null;
  isDefault: boolean;
  pPr: Element | null;
  rPr: Element | null;
  tblPr: Element | null;
  tcPr: Element | null;
  conditional: Map<string, Element>;
}
