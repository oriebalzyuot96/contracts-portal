import { child, kids, make, numAttr, attr, onOff, W_NS } from './xml';

/** Page size, orientation and margins of a section, in twips. Margins are physical page sides. */
export interface PageGeometry {
  width: number;
  height: number;
  landscape: boolean;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** A4 portrait with Word's default margins, used when a section has no w:pgSz / w:pgMar. */
const DEFAULT_GEOMETRY: PageGeometry = { width: 11906, height: 16838, landscape: false, top: 1440, bottom: 1440, left: 1440, right: 1440 };
/** Children of w:sectPr that come before w:pgSz in the schema sequence. */
const BEFORE_SIZE = ['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type'];
const DEFAULT_HEADER_DIST = '708';

export const TWIPS_PER_CM = 1440 / 2.54;

/**
 * w:w and w:h are the page's size as printed (17.6.13); w:orient only says how the printer feeds
 * the paper, so a page is landscape when it is wider than tall, whatever w:orient says. Word
 * itself opens a landscape w:orient with portrait w and h as a portrait page.
 */
export function readPageGeometry(sect: Element | null): PageGeometry {
  const size = child(sect, 'pgSz');
  const mar = child(sect, 'pgMar');
  const d = DEFAULT_GEOMETRY;
  const width = numAttr(size, 'w') ?? d.width;
  const height = numAttr(size, 'h') ?? d.height;
  return {
    width,
    height,
    landscape: width > height || (width === height && attr(size, 'orient') === 'landscape'),
    top: numAttr(mar, 'top') ?? d.top,
    bottom: numAttr(mar, 'bottom') ?? d.bottom,
    left: numAttr(mar, 'left') ?? d.left,
    right: numAttr(mar, 'right') ?? d.right,
  };
}

function setW(el: Element, name: string, value: string | null) {
  if (value === null) el.removeAttributeNS(W_NS, name);
  else el.setAttributeNS(W_NS, 'w:' + name, value);
}

/** Inserts `el` after the last child named in `after`, keeping the w:sectPr sequence valid. */
function place(sect: Element, el: Element, after: string[]) {
  const list = kids(sect);
  let anchor: Element | null = null;
  for (const c of list) if (c.namespaceURI === W_NS && after.includes(c.localName)) anchor = c;
  sect.insertBefore(el, anchor ? anchor.nextSibling : sect.firstChild);
}

/**
 * A copy of a section's properties with the new page size, orientation and margins. Everything else
 * in w:sectPr (headers, columns, borders, gutter, header distance) is kept. Property elements are
 * never changed in place, so undo snapshots that share the old one stay valid.
 */
export function withPageGeometry(sect: Element | null, g: PageGeometry): Element {
  const copy = (sect?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  let size = child(copy, 'pgSz');
  if (!size) {
    size = make('pgSz');
    place(copy, size, BEFORE_SIZE);
  }
  setW(size, 'w', String(Math.round(g.width)));
  setW(size, 'h', String(Math.round(g.height)));
  setW(size, 'orient', g.landscape ? 'landscape' : null);
  let mar = child(copy, 'pgMar');
  if (!mar) {
    mar = make('pgMar', { header: DEFAULT_HEADER_DIST, footer: DEFAULT_HEADER_DIST, gutter: '0' });
    place(copy, mar, [...BEFORE_SIZE, 'pgSz']);
  }
  setW(mar, 'top', String(Math.round(g.top)));
  setW(mar, 'bottom', String(Math.round(g.bottom)));
  setW(mar, 'left', String(Math.round(g.left)));
  setW(mar, 'right', String(Math.round(g.right)));
  return copy;
}

/** A copy of a section's properties starting the way `type` says; null is Word's default, next page. */
export function withSectionType(sect: Element, type: string | null): Element {
  const copy = sect.cloneNode(true) as Element;
  const old = child(copy, 'type');
  if (old) copy.removeChild(old);
  if (type && type !== 'nextPage') place(copy, make('type', { val: type }), ['headerReference', 'footerReference', 'footnotePr', 'endnotePr']);
  return copy;
}

/** How a section's text is laid out beyond its page size: columns, line numbers and a page border. */
export interface SectionLayout {
  columns: number;
  /** Number format of the page numbers (w:pgNumType w:fmt): decimal, upperRoman, lowerRoman, upperLetter, lowerLetter, arabicAlpha, arabicAbjad, hindiNumbers. */
  pageFormat: string;
  /** Number the section's first page starts at (w:pgNumType w:start), or null to continue the previous section. */
  pageStart: number | null;
  /** none, or Word's w:lnNumType w:restart: continuous, newPage, newSection. */
  lineNumbers: 'none' | 'continuous' | 'newPage' | 'newSection';
  /** Every how-many-th line is numbered (w:lnNumType w:countBy); absent means every line. */
  lineNumberStep?: number;
  /** The number the first line carries (w:lnNumType w:start is that less one); absent means 1. */
  lineNumberStart?: number;
  /** A single-line box around the page, in this hex colour; null for no border. */
  border: string | null;
}

/** CT_SectPr in schema order (ECMA-376 Part 1 17.6.17). */
const SECT_ORDER = [
  'headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType',
  'pgNumType', 'cols', 'formProt', 'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid', 'printerSettings', 'sectPrChange',
];
const before = (name: string) => SECT_ORDER.slice(0, SECT_ORDER.indexOf(name));
const COLUMN_SPACE = '720';

export function readSectionLayout(sect: Element | null): SectionLayout {
  const cols = child(sect, 'cols');
  const ln = child(sect, 'lnNumType');
  const top = child(child(sect, 'pgBorders'), 'top');
  const restart = attr(ln, 'restart');
  const lineStep = Math.round(numAttr(ln, 'countBy') ?? 1);
  const lineStart = Math.round(numAttr(ln, 'start') ?? 0) + 1;
  const shown = !!top && attr(top, 'val') !== 'nil' && attr(top, 'val') !== 'none';
  const numType = child(sect, 'pgNumType');
  const start = numAttr(numType, 'start');
  return {
    columns: Math.max(1, numAttr(cols, 'num') ?? 1),
    pageFormat: attr(numType, 'fmt') ?? 'decimal',
    pageStart: start === null ? null : Math.round(start),
    ...(lineStep > 1 ? { lineNumberStep: lineStep } : {}),
    ...(lineStart > 1 ? { lineNumberStart: lineStart } : {}),
    lineNumbers: !ln || (numAttr(ln, 'countBy') ?? 1) <= 0 ? 'none' : restart === 'continuous' || restart === 'newSection' ? restart : 'newPage',
    border: shown ? (attr(top, 'color') && attr(top, 'color') !== 'auto' ? attr(top, 'color')! : '000000') : null,
  };
}

/**
 * A copy of a section's properties with these columns, line numbers and page border, each in its
 * schema place; other children are kept. One column, no numbers and no border remove the elements.
 */
export function withSectionLayout(sect: Element | null, l: SectionLayout): Element {
  const copy = (sect?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  const now = readSectionLayout(sect);
  const keep = {
    cols: now.columns === l.columns,
    lnNumType: now.lineNumbers === l.lineNumbers && (now.lineNumberStep ?? 1) === (l.lineNumberStep ?? 1) && (now.lineNumberStart ?? 1) === (l.lineNumberStart ?? 1),
    pgBorders: now.border === l.border,
    pgNumType: now.pageFormat === l.pageFormat && now.pageStart === l.pageStart,
  };
  const distance = attr(child(copy, 'lnNumType'), 'distance');
  for (const name of ['cols', 'lnNumType', 'pgBorders', 'pgNumType'] as const) {
    const old = child(copy, name);
    if (old && !keep[name]) copy.removeChild(old);
  }
  if (l.border && !keep.pgBorders) {
    const pb = make('pgBorders', { offsetFrom: 'page' });
    for (const side of ['top', 'left', 'bottom', 'right']) pb.appendChild(make(side, { val: 'single', sz: '8', space: '24', color: l.border }));
    place(copy, pb, before('pgBorders'));
  }
  if (l.lineNumbers !== 'none' && !keep.lnNumType) {
    const attrs: Record<string, string> = { countBy: String(Math.max(1, l.lineNumberStep ?? 1)), restart: l.lineNumbers };
    if ((l.lineNumberStart ?? 1) > 1) attrs['start'] = String((l.lineNumberStart ?? 1) - 1);
    if (distance) attrs['distance'] = distance;
    place(copy, make('lnNumType', attrs), before('lnNumType'));
  }
  if (!keep.pgNumType && (l.pageFormat !== 'decimal' || l.pageStart !== null)) {
    const numType = make('pgNumType', l.pageFormat === 'decimal' ? {} : { fmt: l.pageFormat });
    if (l.pageStart !== null) numType.setAttributeNS(W_NS, 'w:start', String(l.pageStart));
    place(copy, numType, before('pgNumType'));
  }
  if (l.columns > 1 && !keep.cols) place(copy, make('cols', { num: String(l.columns), space: COLUMN_SPACE }), before('cols'));
  return copy;
}

/** Gutter and vertical alignment of a section, beyond its size and margins. */
export interface SectionExtras {
  /** Extra binding margin in twips (w:gutter of w:pgMar). */
  gutter: number;
  /** The gutter is on the right of the page (w:rtlGutter). */
  gutterRight: boolean;
  vAlign: 'top' | 'center' | 'bottom' | 'both';
}

export function readSectionExtras(sect: Element | null): SectionExtras {
  const v = attr(child(sect, 'vAlign'), 'val');
  return {
    gutter: numAttr(child(sect, 'pgMar'), 'gutter') ?? 0,
    gutterRight: onOff(child(sect, 'rtlGutter')) === true,
    vAlign: v === 'center' || v === 'bottom' || v === 'both' ? v : 'top',
  };
}

/** A copy of a section's properties with this gutter and vertical alignment, in schema order. */
export function withSectionExtras(sect: Element | null, e: SectionExtras): Element {
  const copy = (sect?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  let mar = child(copy, 'pgMar');
  if (!mar) {
    mar = make('pgMar', { top: '1440', right: '1440', bottom: '1440', left: '1440', header: DEFAULT_HEADER_DIST, footer: DEFAULT_HEADER_DIST, gutter: '0' });
    place(copy, mar, [...BEFORE_SIZE, 'pgSz']);
  }
  setW(mar, 'gutter', String(Math.max(0, Math.round(e.gutter))));
  for (const name of ['rtlGutter', 'vAlign']) {
    const old = child(copy, name);
    if (old) copy.removeChild(old);
  }
  if (e.vAlign !== 'top') place(copy, make('vAlign', { val: e.vAlign }), before('vAlign'));
  if (e.gutterRight && e.gutter > 0) place(copy, make('rtlGutter'), before('rtlGutter'));
  return copy;
}
