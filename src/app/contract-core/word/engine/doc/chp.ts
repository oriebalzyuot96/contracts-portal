import { Bytes } from './bytes';
import {
  Border,
  brc,
  brc80,
  borderXml,
  colorRef,
  esc,
  highlightName,
  icoColor,
  langTag,
  Shading,
  shd,
  shd80,
  shdXml,
} from './common';
import { dttm, Sprm, sprms } from './sprm';
import { ToggleKey } from './chp.enum';

/** Character properties that the converter carries to w:rPr. Unset means "as the style". */
export interface Chp {
  istd?: number;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  dstrike?: boolean;
  outline?: boolean;
  shadow?: boolean;
  emboss?: boolean;
  imprint?: boolean;
  smallCaps?: boolean;
  caps?: boolean;
  vanish?: boolean;
  boldCs?: boolean;
  italicCs?: boolean;
  rtl?: boolean;
  cs?: boolean;
  underline?: string;
  underlineColor?: string;
  color?: string;
  highlight?: string;
  sz?: number;
  szCs?: number;
  fontAscii?: number;
  fontEa?: number;
  fontHAnsi?: number;
  fontCs?: number;
  lang?: number;
  langEa?: number;
  langCs?: number;
  vertAlign?: string;
  spacing?: number;
  position?: number;
  kern?: number;
  scale?: number;
  shd?: Shading | null;
  border?: Border | null;
  /** Special character: pictures, note references, field marks. */
  spec?: boolean;
  picLocation?: number;
  ole?: boolean;
  data?: boolean;
  fieldVanish?: boolean;
  symbol?: { font: number; char: number };
  ins?: boolean;
  insAuthor?: number;
  insDate?: string | null;
  del?: boolean;
  delAuthor?: number;
  delDate?: string | null;
}

const TOGGLES: Record<number, ToggleKey> = {
  0x0835: ToggleKey.Bold,
  0x0836: ToggleKey.Italic,
  0x0837: ToggleKey.Strike,
  0x0838: ToggleKey.Outline,
  0x0839: ToggleKey.Shadow,
  0x083a: ToggleKey.SmallCaps,
  0x083b: ToggleKey.Caps,
  0x083c: ToggleKey.Vanish,
  0x0858: ToggleKey.Emboss,
  0x0854: ToggleKey.Imprint,
  0x2a53: ToggleKey.Dstrike,
  0x085c: ToggleKey.BoldCs,
  0x085d: ToggleKey.ItalicCs,
};

const UNDERLINES: Record<number, string> = {
  0: 'none',
  1: 'single',
  2: 'words',
  3: 'double',
  4: 'dotted',
  6: 'thick',
  7: 'dash',
  9: 'dotDash',
  10: 'dotDotDash',
  11: 'wave',
  20: 'dottedHeavy',
  23: 'dashedHeavy',
  25: 'dashDotHeavy',
  26: 'dashDotDotHeavy',
  27: 'wavyHeavy',
  39: 'dashLong',
  43: 'wavyDouble',
  55: 'dashLongHeavy',
};

/**
 * Applies the character sprms of a grpprl. `styleValue` answers what a toggle is in the style,
 * for the "opposite of the style" operand.
 */
export function applyChp(
  chp: Chp,
  grpprl: Uint8Array | null,
  styleValue: (key: ToggleKey) => boolean = () => false
): Chp {
  for (const s of sprms(grpprl)) applyOne(chp, s, styleValue);
  return chp;
}

function applyOne(chp: Chp, { op, arg }: Sprm, styleValue: (key: ToggleKey) => boolean) {
  const toggle = TOGGLES[op];
  if (toggle) {
    const v = arg.u8(0);
    if (v === 0x80) delete chp[toggle];
    else chp[toggle] = v === 0x81 ? !styleValue(toggle) : v === 1;
    return;
  }
  switch (op) {
    case 0x0800:
      chp.del = flag(arg);
      break;
    case 0x0801:
      chp.ins = flag(arg);
      break;
    case 0x4804:
      chp.insAuthor = arg.u16(0);
      break;
    case 0x6805:
      chp.insDate = dttm(arg.u32(0));
      break;
    case 0x4863:
      chp.delAuthor = arg.u16(0);
      break;
    case 0x6864:
      chp.delDate = dttm(arg.u32(0));
      break;
    case 0x0802:
      chp.fieldVanish = flag(arg);
      break;
    case 0x6a03:
      chp.picLocation = arg.u32(0);
      break;
    case 0x0806:
      chp.data = flag(arg);
      break;
    case 0x080a:
      chp.ole = flag(arg);
      break;
    case 0x0855:
      chp.spec = flag(arg);
      break;
    case 0x6a09:
      chp.symbol = { font: arg.u16(0), char: arg.u16(2) };
      break;
    case 0x2a0c:
      chp.highlight = highlightName(arg.u8(0));
      break;
    case 0x4a30:
      chp.istd = arg.u16(0);
      break;
    case 0x2a33:
      clearFormatting(chp);
      break;
    case 0x2a3e:
      chp.underline = UNDERLINES[arg.u8(0)] ?? 'single';
      break;
    case 0x8840:
      chp.spacing = arg.i16(0);
      break;
    case 0x2a42:
      chp.color = icoColor(arg.u8(0));
      break;
    case 0x6870:
      chp.color = colorRef(arg, 0);
      break;
    case 0x6877:
      chp.underlineColor = colorRef(arg, 0);
      break;
    case 0x4a43:
      chp.sz = arg.u16(0);
      break;
    case 0x4a61:
      chp.szCs = arg.u16(0);
      break;
    case 0x4845:
      chp.position = arg.i16(0);
      break;
    case 0x2a48:
      chp.vertAlign = ['baseline', 'superscript', 'subscript'][arg.u8(0)] ?? 'baseline';
      break;
    case 0x484b:
      chp.kern = arg.u16(0);
      break;
    case 0x4852:
      chp.scale = arg.u16(0);
      break;
    case 0x4a4f:
      chp.fontAscii = arg.u16(0);
      break;
    case 0x4a50:
      chp.fontEa = arg.u16(0);
      break;
    case 0x4a51:
      chp.fontHAnsi = arg.u16(0);
      break;
    case 0x4a5e:
      chp.fontCs = arg.u16(0);
      break;
    case 0x085a:
      chp.rtl = flag(arg);
      break;
    case 0x0882:
      chp.cs = flag(arg);
      break;
    case 0x485f:
      chp.langCs = arg.u16(0);
      break;
    case 0x486d:
    case 0x4873:
      chp.lang = arg.u16(0);
      break;
    case 0x486e:
    case 0x4874:
      chp.langEa = arg.u16(0);
      break;
    case 0x4866:
      chp.shd = shd80(arg, 0);
      break;
    case 0xca71:
      chp.shd = shd(arg, 0);
      break;
    case 0x6865:
      chp.border = brc80(arg, 0);
      break;
    case 0xca72:
      chp.border = brc(arg, 0);
      break;
  }
}

/** A flag operand: 1, or 0x81 (the opposite of an unset style value), means on. */
const flag = (arg: Bytes) => arg.u8(0) === 1 || arg.u8(0) === 0x81;

function clearFormatting(chp: Chp) {
  const keep: (keyof Chp)[] = [
    'spec',
    'picLocation',
    'ole',
    'data',
    'fieldVanish',
    'symbol',
    'ins',
    'insAuthor',
    'insDate',
    'del',
    'delAuthor',
    'delDate',
  ];
  for (const k of Object.keys(chp) as (keyof Chp)[]) if (!keep.includes(k)) delete chp[k];
}

const on = (name: string, v: boolean | undefined) =>
  v === undefined ? '' : v ? `<w:${name}/>` : `<w:${name} w:val="0"/>`;

/** w:rPr children in schema order. */
export function rPrXml(
  chp: Chp,
  fonts: string[],
  styleId: (istd: number) => string | null
): string {
  let x = '';
  if (chp.istd !== undefined && chp.istd !== 10) {
    const id = styleId(chp.istd);
    if (id) x += `<w:rStyle w:val="${esc(id)}"/>`;
  }
  const font = (i: number | undefined) => (i === undefined ? undefined : fonts[i]);
  const f = {
    ascii: font(chp.fontAscii),
    eastAsia: font(chp.fontEa),
    hAnsi: font(chp.fontHAnsi),
    cs: font(chp.fontCs),
  };
  const fa = Object.entries(f)
    .filter(([, v]) => v)
    .map(([k, v]) => ` w:${k}="${esc(v!)}"`)
    .join('');
  if (fa) x += `<w:rFonts${fa}/>`;
  x += on('b', chp.bold) + on('bCs', chp.boldCs) + on('i', chp.italic) + on('iCs', chp.italicCs);
  x +=
    on('caps', chp.caps) +
    on('smallCaps', chp.smallCaps) +
    on('strike', chp.strike) +
    on('dstrike', chp.dstrike);
  x +=
    on('outline', chp.outline) +
    on('shadow', chp.shadow) +
    on('emboss', chp.emboss) +
    on('imprint', chp.imprint);
  x += on('vanish', chp.vanish);
  if (chp.color) x += `<w:color w:val="${chp.color}"/>`;
  if (chp.spacing) x += `<w:spacing w:val="${chp.spacing}"/>`;
  if (chp.scale && chp.scale !== 100) x += `<w:w w:val="${chp.scale}"/>`;
  if (chp.kern) x += `<w:kern w:val="${chp.kern}"/>`;
  if (chp.position) x += `<w:position w:val="${chp.position}"/>`;
  if (chp.sz) x += `<w:sz w:val="${chp.sz}"/>`;
  if (chp.szCs) x += `<w:szCs w:val="${chp.szCs}"/>`;
  if (chp.highlight && chp.highlight !== 'none') x += `<w:highlight w:val="${chp.highlight}"/>`;
  if (chp.underline)
    x += `<w:u w:val="${chp.underline}"${chp.underlineColor && chp.underlineColor !== 'auto' ? ` w:color="${chp.underlineColor}"` : ''}/>`;
  if (chp.border) x += borderXml('bdr', chp.border);
  x += shdXml(chp.shd);
  if (chp.vertAlign) x += `<w:vertAlign w:val="${chp.vertAlign}"/>`;
  x += on('rtl', chp.rtl) + on('cs', chp.cs);
  const lang = {
    val: langTag(chp.lang ?? 0),
    eastAsia: langTag(chp.langEa ?? 0),
    bidi: langTag(chp.langCs ?? 0),
  };
  const la = Object.entries(lang)
    .filter(([, v]) => v)
    .map(([k, v]) => ` w:${k}="${v}"`)
    .join('');
  if (la) x += `<w:lang${la}/>`;
  return x;
}
