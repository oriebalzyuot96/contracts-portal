import { attr, child, childrenNamed, kids, make, numAttr, W_NS } from './xml';

/** Word's Columns presets: equal columns, or two columns with the narrow one on the left or right. */
export type ColumnPreset = 'equal' | 'left' | 'right';

/** The newspaper columns of a section (w:cols). */
export interface SectionColumns {
  count: number;
  preset: ColumnPreset;
  /** Gap between columns, in twips. */
  space: number;
  /** A vertical line is drawn between the columns (w:sep). */
  line: boolean;
}

export const DEFAULT_COLUMN_SPACE = 720;
export const MAX_COLUMNS = 6;
/** Share of the text width Word gives the narrow column of its Left and Right presets. */
const NARROW_SHARE = 0.305;
/** Children of w:sectPr that come before w:cols in the schema sequence (17.6.17). */
const BEFORE_COLS = ['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType', 'pgNumType'];

const isTrue = (v: string | null) => v === '1' || v === 'true' || v === 'on';

export function readSectionColumns(sect: Element | null): SectionColumns {
  const cols = child(sect, 'cols');
  const list = childrenNamed(cols, 'col');
  const unequal = list.length > 0 && !isTrue(attr(cols, 'equalWidth'));
  const count = unequal ? list.length : Math.max(1, Math.round(numAttr(cols, 'num') ?? 1));
  const widths = list.map((c) => numAttr(c, 'w') ?? 0);
  const preset: ColumnPreset = unequal && count === 2 && widths[0] !== widths[1] ? (widths[0] < widths[1] ? 'left' : 'right') : 'equal';
  const space = (unequal ? numAttr(list[0], 'space') : null) ?? numAttr(cols, 'space') ?? DEFAULT_COLUMN_SPACE;
  return { count, preset, space: Math.max(0, Math.round(space)), line: isTrue(attr(cols, 'sep')) };
}

/**
 * A copy of a section's properties with these columns; other children are kept. `textWidth` is the
 * width between the margins in twips, which the unequal presets divide. One plain column removes w:cols.
 */
export function withSectionColumns(sect: Element | null, c: SectionColumns, textWidth: number): Element {
  const copy = (sect?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  const old = child(copy, 'cols');
  if (old) copy.removeChild(old);
  const unequal = c.preset !== 'equal';
  const count = unequal ? 2 : Math.min(MAX_COLUMNS, Math.max(1, Math.round(c.count)));
  if (count === 1) return copy;
  const space = Math.max(0, Math.round(c.space));
  const cols = make('cols', { num: String(count), space: String(space) });
  if (c.line) cols.setAttributeNS(W_NS, 'w:sep', '1');
  if (unequal) {
    cols.setAttributeNS(W_NS, 'w:equalWidth', '0');
    const room = Math.max(0, textWidth - space);
    const narrow = Math.round(room * NARROW_SHARE);
    const [first, second] = c.preset === 'left' ? [narrow, room - narrow] : [room - narrow, narrow];
    cols.appendChild(make('col', { w: String(first), space: String(space) }));
    cols.appendChild(make('col', { w: String(second) }));
  }
  let anchor: Element | null = null;
  for (const k of kids(copy)) if (k.namespaceURI === W_NS && BEFORE_COLS.includes(k.localName)) anchor = k;
  copy.insertBefore(cols, anchor ? anchor.nextSibling : copy.firstChild);
  return copy;
}

/** The width between the side margins and the gutter of a section, in twips. */
export function sectionTextWidth(sect: Element | null): number {
  const size = child(sect, 'pgSz');
  const mar = child(sect, 'pgMar');
  return Math.max(0, (numAttr(size, 'w') ?? 11906) - (numAttr(mar, 'left') ?? 1440) - (numAttr(mar, 'right') ?? 1440) - (numAttr(mar, 'gutter') ?? 0));
}
