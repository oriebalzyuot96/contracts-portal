import type { Editor } from './editor';
import { findStyle, mergeIntoStyle } from './style-defs';
import { ensureBuiltin } from './style-builtins';
import { StyleSheet } from './styles';
import { child, kids, make, W_NS, withProp } from './xml';

/**
 * Word's Design tab: style sets change the document defaults (w:docDefaults) and the heading
 * styles' fonts, sizes and colours; paragraph spacing presets change the default paragraph
 * spacing. The Normal style loses its own font, size, colour and spacing so the defaults show.
 * Each is one undo step over styles.xml.
 */
export enum StyleSet {
  Classic = 'classic',
  Modern = 'modern',
  FormalArabic = 'formalArabic',
  Compact = 'compact',
  Elegant = 'elegant',
  Basic = 'basic',
  Lines = 'lines',
  Shaded = 'shaded',
  Centered = 'centered',
  Casual = 'casual',
}

export enum SpacingPreset {
  None = 'none',
  Compact = 'compact',
  Tight = 'tight',
  Open = 'open',
  Relaxed = 'relaxed',
  Double = 'double',
}

interface Fonts {
  latin: string;
  cs: string;
  /** Half-points, for Latin and for complex script text. */
  size: number;
  sizeCs: number;
  color: string | null;
}

interface SetSpec {
  body: Fonts;
  heading: Omit<Fonts, 'size' | 'sizeCs'> & { bold: boolean; sizes: [number, number, number] };
  /** Title and Heading 1 centred. */
  centered?: boolean;
  /** A line under Heading 1 and Heading 2, in this RRGGBB colour. */
  rule?: string;
  /** Heading 1 on a band of this RRGGBB colour, its text white. */
  shade?: string;
}

/** Custom paragraph spacing: space before and after in twips, line spacing in 240ths of a line. */
export interface ParagraphSpacing {
  before: number;
  after: number;
  line: number;
}

/** How a style set looks, for drawing its thumbnail: sizes in points, colours as #RRGGBB. */
export interface StyleSetLook {
  bodyLatin: string;
  bodyCs: string;
  headingLatin: string;
  headingCs: string;
  bodyColor: string | null;
  headingColor: string | null;
  headingBold: boolean;
  titleSize: number;
  headingSize: number;
  bodySize: number;
  centered: boolean;
  rule: string | null;
  shade: string | null;
}

const SETS: Record<StyleSet, SetSpec> = {
  [StyleSet.Classic]: {
    body: { latin: 'Times New Roman', cs: 'Times New Roman', size: 24, sizeCs: 24, color: null },
    heading: {
      latin: 'Times New Roman',
      cs: 'Times New Roman',
      color: '000000',
      bold: true,
      sizes: [32, 28, 26],
    },
  },
  [StyleSet.Modern]: {
    body: { latin: 'Calibri', cs: 'Arial', size: 22, sizeCs: 22, color: null },
    heading: {
      latin: 'Calibri Light',
      cs: 'Arial',
      color: '2F5496',
      bold: false,
      sizes: [32, 26, 24],
    },
  },
  [StyleSet.FormalArabic]: {
    body: { latin: 'Times New Roman', cs: 'Traditional Arabic', size: 24, sizeCs: 28, color: null },
    heading: {
      latin: 'Times New Roman',
      cs: 'Traditional Arabic',
      color: '1F3864',
      bold: true,
      sizes: [32, 28, 26],
    },
  },
  [StyleSet.Compact]: {
    body: { latin: 'Arial', cs: 'Arial', size: 20, sizeCs: 20, color: null },
    heading: { latin: 'Arial', cs: 'Arial', color: '404040', bold: true, sizes: [28, 24, 22] },
  },
  [StyleSet.Elegant]: {
    body: { latin: 'Georgia', cs: 'Sakkal Majalla', size: 22, sizeCs: 26, color: '262626' },
    heading: {
      latin: 'Georgia',
      cs: 'Sakkal Majalla',
      color: '833C0B',
      bold: false,
      sizes: [34, 28, 24],
    },
  },
  [StyleSet.Basic]: {
    body: { latin: 'Calibri', cs: 'Arial', size: 22, sizeCs: 22, color: null },
    heading: { latin: 'Calibri', cs: 'Arial', color: '000000', bold: true, sizes: [28, 26, 24] },
  },
  [StyleSet.Lines]: {
    body: { latin: 'Calibri', cs: 'Arial', size: 22, sizeCs: 22, color: null },
    heading: { latin: 'Calibri Light', cs: 'Arial', color: '1F4E79', bold: false, sizes: [32, 26, 24] },
    rule: '1F4E79',
  },
  [StyleSet.Shaded]: {
    body: { latin: 'Calibri', cs: 'Arial', size: 22, sizeCs: 22, color: null },
    heading: { latin: 'Calibri', cs: 'Arial', color: '2F5496', bold: true, sizes: [28, 26, 24] },
    shade: '2F5496',
  },
  [StyleSet.Centered]: {
    body: { latin: 'Cambria', cs: 'Simplified Arabic', size: 22, sizeCs: 24, color: null },
    heading: { latin: 'Cambria', cs: 'Simplified Arabic', color: '404040', bold: true, sizes: [32, 26, 24] },
    centered: true,
  },
  [StyleSet.Casual]: {
    body: { latin: 'Trebuchet MS', cs: 'Tahoma', size: 22, sizeCs: 22, color: '333333' },
    heading: { latin: 'Trebuchet MS', cs: 'Tahoma', color: 'C55A11', bold: true, sizes: [30, 26, 22] },
  },
};

/** Space after in twips and line spacing in 240ths of a line, as Word's Paragraph Spacing gallery. */
const SPACING: Record<SpacingPreset, { after: number; line: number }> = {
  [SpacingPreset.None]: { after: 0, line: 240 },
  [SpacingPreset.Compact]: { after: 80, line: 240 },
  [SpacingPreset.Tight]: { after: 120, line: 264 },
  [SpacingPreset.Open]: { after: 200, line: 276 },
  [SpacingPreset.Relaxed]: { after: 120, line: 360 },
  [SpacingPreset.Double]: { after: 160, line: 480 },
};

export const STYLE_SETS = Object.values(StyleSet);
export const SPACING_PRESETS = Object.values(SpacingPreset);

/** The spacing a preset of the gallery stands for. */
export function presetSpacing(preset: SpacingPreset): ParagraphSpacing {
  return { before: 0, ...SPACING[preset] };
}

const hash = (c: string | null | undefined) => (c ? '#' + c : null);

export function styleSetLook(set: StyleSet): StyleSetLook {
  const { body, heading, centered, rule, shade } = SETS[set];
  return {
    bodyLatin: body.latin,
    bodyCs: body.cs,
    headingLatin: heading.latin,
    headingCs: heading.cs,
    bodyColor: hash(body.color),
    headingColor: hash(heading.color),
    headingBold: heading.bold,
    titleSize: heading.sizes[0] / 2 + 6,
    headingSize: heading.sizes[0] / 2,
    bodySize: body.size / 2,
    centered: !!centered,
    rule: hash(rule),
    shade: hash(shade),
  };
}

/** The styles part as it was before the first style set or spacing change of this session, per document. */
const ORIGINAL = new WeakMap<object, Document | null>();

function rememberOriginal(ed: Editor) {
  if (!ORIGINAL.has(ed.doc)) ORIGINAL.set(ed.doc, (ed.doc.defs.styles?.cloneNode(true) as Document | undefined) ?? null);
}

/** Whether a style set or spacing was applied in this session, so there are original styles to go back to. */
export function canResetStyles(ed: Editor): boolean {
  return ORIGINAL.has(ed.doc);
}

/** The w:rPr or w:pPr inside w:docDefaults, created in schema order when missing. */
function defaultsProps(root: Element, kind: 'rPr' | 'pPr'): Element {
  let defaults = child(root, 'docDefaults');
  if (!defaults) {
    defaults = make('docDefaults');
    root.insertBefore(defaults, root.firstElementChild);
  }
  const holder = kind === 'rPr' ? 'rPrDefault' : 'pPrDefault';
  let box = child(defaults, holder);
  if (!box) {
    box = make(holder);
    defaults.insertBefore(box, kind === 'rPr' ? defaults.firstElementChild : null);
  }
  let props = child(box, kind);
  if (!props) {
    props = make(kind);
    box.appendChild(props);
  }
  return props;
}

function replaceProps(old: Element, next: Element | null, kind: 'rPr' | 'pPr') {
  old.replaceWith(next ?? make(kind));
}

const fontsEl = (latin: string, cs: string) =>
  make('rFonts', { ascii: latin, hAnsi: latin, eastAsia: latin, cs });
const sizeEls = (size: number, sizeCs: number) => [
  make('sz', { val: String(size) }),
  make('szCs', { val: String(sizeCs) }),
];

/** Removes properties from a style's w:rPr or w:pPr. */
function dropFromStyle(style: Element | null, kind: 'rPr' | 'pPr', names: string[]) {
  const props = child(style, kind);
  if (!props) return;
  for (const c of kids(props))
    if (c.namespaceURI === W_NS && names.includes(c.localName)) props.removeChild(c);
  if (!props.children.length && !props.attributes.length) props.remove();
}

function writeStyleSet(doc: Document, sheet: StyleSheet, spec: SetSpec) {
  const root = doc.documentElement;
  const rPr = defaultsProps(root, 'rPr');
  let next: Element | null = withProp(rPr, 'rPr', 'rFonts', fontsEl(spec.body.latin, spec.body.cs));
  for (const el of sizeEls(spec.body.size, spec.body.sizeCs))
    next = withProp(next, 'rPr', el.localName, el);
  next = withProp(
    next,
    'rPr',
    'color',
    spec.body.color ? make('color', { val: spec.body.color }) : null
  );
  replaceProps(rPr, next, 'rPr');
  const normal = sheet.paragraphStyleId(null);
  if (normal) dropFromStyle(findStyle(root, normal), 'rPr', ['rFonts', 'sz', 'szCs', 'color']);
  const h = spec.heading;
  const extraCs = spec.body.sizeCs - spec.body.size;
  for (let level = 1; level <= 9; level++) {
    const builtin = `Heading${level}`;
    const id =
      level <= 3
        ? ensureBuiltin(doc, sheet, builtin)
        : ([...sheet.styles.values()].find(s => s.name.toLowerCase() === `heading ${level}`)?.id ??
          (findStyle(root, builtin) ? builtin : null));
    if (!id || !findStyle(root, id)) continue;
    const props = [fontsEl(h.latin, h.cs), make('color', { val: h.color ?? 'auto' })];
    for (const n of ['b', 'bCs']) props.push(make(n, h.bold ? {} : { val: '0' }));
    if (level <= 3) props.push(...sizeEls(h.sizes[level - 1], h.sizes[level - 1] + extraCs));
    mergeIntoStyle(doc, id, [], props);
  }
  const title = [...sheet.styles.values()].find(s => s.name.toLowerCase() === 'title')?.id;
  if (title && findStyle(root, title)) {
    mergeIntoStyle(
      doc,
      title,
      [],
      [fontsEl(h.latin, h.cs), make('color', { val: h.color ?? 'auto' })]
    );
    writeLook(doc, title, spec.centered ? [make('jc', { val: 'center' })] : [], ['jc']);
  }
  for (const [level, builtin] of [[1, 'Heading1'], [2, 'Heading2']] as const) {
    if (!findStyle(root, builtin)) continue;
    const pPr: Element[] = [];
    if (spec.centered && level === 1) pPr.push(make('jc', { val: 'center' }));
    if (spec.rule) {
      const border = make('pBdr');
      border.appendChild(make('bottom', { val: 'single', sz: level === 1 ? '8' : '4', space: '4', color: spec.rule }));
      pPr.push(border);
    }
    if (spec.shade && level === 1) pPr.push(make('shd', { val: 'clear', color: 'auto', fill: spec.shade }));
    writeLook(doc, builtin, pPr, ['jc', 'pBdr', 'shd']);
    if (spec.shade && level === 1) mergeIntoStyle(doc, builtin, [], [make('color', { val: 'FFFFFF' })]);
  }
}

/** Sets the paragraph properties a set gives a style and removes those of the named ones it does not give. */
function writeLook(doc: Document, id: string, pPr: Element[], names: string[]) {
  const given = pPr.map(el => el.localName);
  dropFromStyle(findStyle(doc.documentElement, id), 'pPr', names.filter(n => !given.includes(n)));
  if (pPr.length) mergeIntoStyle(doc, id, pPr, []);
}

function writeSpacing(doc: Document, sheet: StyleSheet, spacing: ParagraphSpacing) {
  const root = doc.documentElement;
  const pPr = defaultsProps(root, 'pPr');
  const { before, after, line } = spacing;
  replaceProps(
    pPr,
    withProp(
      pPr,
      'pPr',
      'spacing',
      make('spacing', { before: String(before), after: String(after), line: String(line), lineRule: 'auto' })
    ),
    'pPr'
  );
  const normal = sheet.paragraphStyleId(null);
  if (normal) dropFromStyle(findStyle(root, normal), 'pPr', ['spacing']);
}

/** Applies a style set to the whole document as one undo step. */
export function applyStyleSet(ed: Editor, set: StyleSet) {
  const spec = SETS[set];
  if (!spec) return;
  rememberOriginal(ed);
  ed.group(() => ed.doc.editDefs(d => writeStyleSet(d.styles(), ed.doc.styles, spec)));
}

/** Applies a paragraph spacing preset to the document defaults as one undo step. */
export function applyParagraphSpacing(ed: Editor, preset: SpacingPreset) {
  if (!SPACING[preset]) return;
  applyCustomSpacing(ed, presetSpacing(preset));
}

const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));

/** Sets the document's default space before and after (twips) and line spacing (240ths of a line) as one undo step. */
export function applyCustomSpacing(ed: Editor, spacing: ParagraphSpacing) {
  const clean = { before: within(spacing.before, 0, 31680), after: within(spacing.after, 0, 31680), line: within(spacing.line, 120, 2400) };
  rememberOriginal(ed);
  ed.group(() => ed.doc.editDefs(d => writeSpacing(d.styles(), ed.doc.styles, clean)));
}

/** The document's default paragraph spacing as it stands, in the units of ParagraphSpacing. */
export function defaultSpacing(ed: Editor): ParagraphSpacing {
  const a = ed.doc.styles.para(null);
  return { before: Math.round(a.before ?? 0), after: Math.round(a.after ?? 0), line: a.lineRule === 'auto' || !a.lineRule ? Math.round(a.line ?? 240) : 240 };
}

/** Puts back the styles the document had before the first style set or spacing change, as one undo step. */
export function resetStyles(ed: Editor) {
  if (!ORIGINAL.has(ed.doc)) return;
  const original = ORIGINAL.get(ed.doc) ?? null;
  ed.group(() =>
    ed.doc.editDefs(d => {
      const root = d.styles().documentElement;
      while (root.firstChild) root.removeChild(root.firstChild);
      for (const node of Array.from(original?.documentElement.childNodes ?? [])) root.appendChild(root.ownerDocument.importNode(node, true));
    })
  );
}
