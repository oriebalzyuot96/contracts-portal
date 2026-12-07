/**
 * The document theme (word/theme/theme1.xml): its colour scheme and font scheme, which the theme
 * colours and theme fonts of the text and shapes follow. Changes are made on a copy of the part, so
 * undo can put the old one back; a document with no theme gets a complete one.
 */
import type { DocxPackage } from './package';
import { A_NS, parseXml } from './xml';

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const THEME_TYPE = 'application/vnd.openxmlformats-officedocument.theme+xml';
const THEME_PATH = 'word/theme/theme1.xml';
const SLOTS = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'] as const;
const HEX = /^#?[0-9a-f]{6}$/i;

export type ThemeSlot = (typeof SLOTS)[number];

export interface ColorScheme {
  name: string;
  /** #RRGGBB per slot, in the order of the slots. */
  colors: Record<ThemeSlot, string>;
}

export interface FontScheme {
  name: string;
  majorLatin: string;
  minorLatin: string;
  /** Fonts for Arabic and other complex scripts. */
  majorCs: string;
  minorCs: string;
}

export interface ThemeChange {
  colors?: ColorScheme;
  fonts?: FontScheme;
  /** The name of the whole theme (a:theme name), when a named theme is applied. */
  name?: string;
}

/** A whole theme: a colour scheme and a font scheme under one name. */
export interface DocTheme {
  name: string;
  colors: ColorScheme;
  fonts: FontScheme;
}

export const THEME_SLOTS: readonly ThemeSlot[] = SLOTS;

const slotsOf = (c: string[]): Record<ThemeSlot, string> =>
  Object.fromEntries(SLOTS.map((s, i) => [s, c[i]])) as Record<ThemeSlot, string>;

export const COLOR_SCHEMES: readonly ColorScheme[] = [
  { name: 'Office', colors: slotsOf(['#000000', '#FFFFFF', '#44546A', '#E7E6E6', '#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47', '#0563C1', '#954F72']) },
  { name: 'Blue', colors: slotsOf(['#000000', '#FFFFFF', '#17406D', '#DBEFF9', '#0F6FC6', '#009DD9', '#0BD0D9', '#10CF9B', '#7CCA62', '#A5C249', '#F49100', '#85DFD0']) },
  { name: 'Green', colors: slotsOf(['#000000', '#FFFFFF', '#455F51', '#E3DED1', '#549E39', '#8AB833', '#C0CF3A', '#029676', '#4AB5C4', '#0989B1', '#6B9F25', '#BA6906']) },
  { name: 'Orange', colors: slotsOf(['#000000', '#FFFFFF', '#637052', '#CCDDEA', '#E48312', '#BD582C', '#865640', '#9B8357', '#C2BC80', '#94A088', '#2998E3', '#8C8C8C']) },
  { name: 'Slate', colors: slotsOf(['#000000', '#FFFFFF', '#212121', '#C9CDD2', '#4A6C8F', '#6F8FAF', '#8D9DB0', '#B07B3A', '#7D4F50', '#5E7F5C', '#336699', '#7F6084']) },
  { name: 'Red', colors: slotsOf(['#000000', '#FFFFFF', '#505046', '#EEECE1', '#A5300F', '#D55816', '#E19825', '#B19C7D', '#7F5F52', '#B27D49', '#F7B615', '#704404']) },
];

export const FONT_SCHEMES: readonly FontScheme[] = [
  { name: 'Office', majorLatin: 'Calibri Light', minorLatin: 'Calibri', majorCs: 'Times New Roman', minorCs: 'Arial' },
  { name: 'Classic', majorLatin: 'Times New Roman', minorLatin: 'Times New Roman', majorCs: 'Times New Roman', minorCs: 'Times New Roman' },
  { name: 'Modern', majorLatin: 'Arial', minorLatin: 'Arial', majorCs: 'Arial', minorCs: 'Arial' },
  { name: 'Contract', majorLatin: 'Georgia', minorLatin: 'Cambria', majorCs: 'Traditional Arabic', minorCs: 'Simplified Arabic' },
  { name: 'Mono', majorLatin: 'Consolas', minorLatin: 'Courier New', majorCs: 'Courier New', minorCs: 'Courier New' },
];

const byName = <T extends { name: string }>(list: readonly T[], name: string): T => list.find(s => s.name === name) ?? list[0];

/** The gallery of whole themes; each pairs one colour scheme with one font scheme. */
export const DOC_THEMES: readonly DocTheme[] = (
  [
    ['Office', 'Office', 'Office'],
    ['Contract', 'Slate', 'Contract'],
    ['Formal', 'Blue', 'Classic'],
    ['Modern', 'Green', 'Modern'],
    ['Warm', 'Orange', 'Contract'],
    ['Crimson', 'Red', 'Classic'],
    ['Slate', 'Slate', 'Modern'],
    ['Typewriter', 'Office', 'Mono'],
  ] as const
).map(([name, colors, fonts]) => ({ name, colors: byName(COLOR_SCHEMES, colors), fonts: byName(FONT_SCHEMES, fonts) }));

const FMT_SCHEME =
  '<a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
  '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
  '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
  '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>';

const fontXml = (tag: 'majorFont' | 'minorFont', latin: string, cs: string) =>
  `<a:${tag}><a:latin typeface="${esc(latin)}"/><a:ea typeface=""/><a:cs typeface="${esc(cs)}"/></a:${tag}>`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const clean = (c: string) => (HEX.test(c) ? c.replace('#', '').toUpperCase() : '000000');

function colorSchemeXml(scheme: ColorScheme): string {
  return `<a:clrScheme name="${esc(scheme.name)}">${SLOTS.map(s => `<a:${s}><a:srgbClr val="${clean(scheme.colors[s])}"/></a:${s}>`).join('')}</a:clrScheme>`;
}

function fontSchemeXml(scheme: FontScheme): string {
  return `<a:fontScheme name="${esc(scheme.name)}">${fontXml('majorFont', scheme.majorLatin, scheme.majorCs)}${fontXml('minorFont', scheme.minorLatin, scheme.minorCs)}</a:fontScheme>`;
}

function defaultTheme(): Document {
  return parseXml(
    `<a:theme xmlns:a="${A_NS}" name="Office Theme"><a:themeElements>${colorSchemeXml(COLOR_SCHEMES[0])}${fontSchemeXml(FONT_SCHEMES[0])}${FMT_SCHEME}</a:themeElements></a:theme>`
  );
}

function replaceChild(parent: Element, name: string, xml: string) {
  const fresh = parseXml(`<a:x xmlns:a="${A_NS}">${xml}</a:x>`).documentElement.firstElementChild!;
  const imported = parent.ownerDocument.importNode(fresh, true);
  const old = Array.from(parent.children).find(c => c.localName === name && c.namespaceURI === A_NS);
  if (old) old.replaceWith(imported);
  else parent.prepend(imported);
}

/** A copy of the theme part with the colour scheme and/or font scheme replaced. */
export function themeWith(theme: Document | null, change: ThemeChange): Document {
  const doc = (theme?.cloneNode(true) as Document | undefined) ?? defaultTheme();
  const elements = doc.documentElement.getElementsByTagNameNS(A_NS, 'themeElements')[0];
  if (!elements) return defaultTheme();
  if (change.name) doc.documentElement.setAttribute('name', change.name);
  if (change.colors) replaceChild(elements, 'clrScheme', colorSchemeXml(change.colors));
  if (change.fonts) {
    const fonts = change.fonts;
    const scheme = elements.getElementsByTagNameNS(A_NS, 'fontScheme')[0];
    if (!scheme) replaceChild(elements, 'fontScheme', fontSchemeXml(fonts));
    else {
      scheme.setAttribute('name', fonts.name);
      for (const [tag, latin, cs] of [['majorFont', fonts.majorLatin, fonts.majorCs], ['minorFont', fonts.minorLatin, fonts.minorCs]] as const) {
        const part = scheme.getElementsByTagNameNS(A_NS, tag)[0];
        if (!part) continue;
        part.getElementsByTagNameNS(A_NS, 'latin')[0]?.setAttribute('typeface', latin);
        part.getElementsByTagNameNS(A_NS, 'cs')[0]?.setAttribute('typeface', cs);
        for (const f of Array.from(part.getElementsByTagNameNS(A_NS, 'font')))
          if (f.getAttribute('script') === 'Arab') f.setAttribute('typeface', cs);
      }
    }
  }
  return doc;
}

/** The colour scheme and font scheme names of a theme, for showing which is in use. */
export function themeNames(theme: Document | null): { colors: string; fonts: string } {
  const name = (tag: string) => theme?.documentElement.getElementsByTagNameNS(A_NS, tag)[0]?.getAttribute('name') ?? '';
  return { colors: name('clrScheme'), fonts: name('fontScheme') };
}

const HEX_VALUE = /^[0-9a-f]{6}$/i;

/** The colour scheme and font scheme a theme holds, for editing a copy of them; gaps take the Office values. */
export function readTheme(theme: Document | null): DocTheme {
  const root = theme?.documentElement;
  const first = (parent: Element | undefined, tag: string) => parent?.getElementsByTagNameNS(A_NS, tag)[0];
  const clr = first(root, 'clrScheme');
  const colors = { ...COLOR_SCHEMES[0].colors };
  for (const slot of SLOTS) {
    const value = first(clr, slot)?.firstElementChild;
    const hex = value?.getAttribute(value.localName === 'sysClr' ? 'lastClr' : 'val') ?? '';
    if (HEX_VALUE.test(hex)) colors[slot] = '#' + hex.toUpperCase();
  }
  const fonts = first(root, 'fontScheme');
  const face = (part: 'majorFont' | 'minorFont', tag: 'latin' | 'cs', fallback: string) =>
    first(first(fonts, part), tag)?.getAttribute('typeface') || fallback;
  const office = FONT_SCHEMES[0];
  return {
    name: root?.getAttribute('name') ?? '',
    colors: { name: clr?.getAttribute('name') ?? '', colors },
    fonts: {
      name: fonts?.getAttribute('name') ?? '',
      majorLatin: face('majorFont', 'latin', office.majorLatin),
      minorLatin: face('minorFont', 'latin', office.minorLatin),
      majorCs: face('majorFont', 'cs', office.majorCs),
      minorCs: face('minorFont', 'cs', office.minorCs),
    },
  };
}

/** Writes the theme part, creating it and its relationship and content type when the package had none. */
export async function writeThemePart(pkg: DocxPackage, theme: Document): Promise<void> {
  const rel = (await pkg.rels(pkg.mainPart)).find(r => r.type.endsWith('/theme'));
  if (rel) return pkg.writeXml(pkg.resolveTarget(pkg.mainPart, rel.target), theme);
  pkg.writeXml(THEME_PATH, theme);
  await pkg.addRelationship(pkg.mainPart, `${REL}/theme`, 'theme/theme1.xml');
  await pkg.setContentType(THEME_PATH, THEME_TYPE);
}
