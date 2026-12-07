import type { Draw } from './layout';
import { attr, child, kids, make, numAttr, W_NS } from './xml';

export type PageBorderSide = 'top' | 'left' | 'bottom' | 'right';
export type PageBorderDisplay = 'allPages' | 'firstPage' | 'notFirstPage';
export type PageBorderOffset = 'page' | 'text';

/** One side of a page border (CT_Border): line style, width in eighths of a point, distance in points, RRGGBB or auto. */
export interface PageBorderLine {
  val: string;
  sz: number;
  space: number;
  color: string;
}

/** w:pgBorders of a section: the sides that carry a line, Word's shadow, what the distance is measured from and which pages show it. */
export interface PageBorders {
  sides: Partial<Record<PageBorderSide, PageBorderLine>>;
  shadow: boolean;
  offsetFrom: PageBorderOffset;
  display: PageBorderDisplay;
}

/** CT_PageBorders children, in schema order (17.6.10). */
export const PAGE_BORDER_SIDES: readonly PageBorderSide[] = ['top', 'left', 'bottom', 'right'];

/** The line styles the Page Borders dialog offers, in Word's order. */
export const PAGE_BORDER_STYLES: readonly string[] = [
  'single', 'dotted', 'dashSmallGap', 'dashed', 'dotDash', 'dotDotDash', 'double', 'triple',
  'thinThickSmallGap', 'thickThinSmallGap', 'thinThickThinSmallGap', 'thinThickMediumGap', 'thickThinMediumGap',
  'thinThickLargeGap', 'thickThinLargeGap', 'dashDotStroked', 'threeDEmboss', 'threeDEngrave', 'outset', 'inset', 'thick',
];

/** Line widths Word lists, in eighths of a point. */
export const PAGE_BORDER_WIDTHS: readonly number[] = [2, 4, 6, 8, 12, 18, 24, 36, 48];

/** Word's limits for a side's distance from the page edge or the text, in points. */
export const MAX_BORDER_SPACE = 31;
/** Word's defaults: 24 pt from the page edge, 4 pt from the text. */
export const DEFAULT_SPACE: Record<PageBorderOffset, number> = { page: 24, text: 4 };

const DISPLAYS: readonly PageBorderDisplay[] = ['allPages', 'firstPage', 'notFirstPage'];
const SECT_BEFORE_BORDERS = ['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc'];
const isOn = (v: string | null) => v === '1' || v === 'true' || v === 'on';
const colorOf = (c: string | null) => (!c || c.toLowerCase() === 'auto' ? 'auto' : c.toUpperCase());
const hidden = (val: string | null) => !val || val === 'nil' || val === 'none';

export function readPageBorders(sect: Element | null): PageBorders | null {
  const pb = child(sect, 'pgBorders');
  if (!pb) return null;
  const sides: PageBorders['sides'] = {};
  let shadow = false;
  for (const name of PAGE_BORDER_SIDES) {
    const el = child(pb, name);
    const val = attr(el, 'val');
    if (!el || hidden(val)) continue;
    sides[name] = {
      val: val!,
      sz: Math.round(numAttr(el, 'sz') ?? 4),
      space: Math.round(numAttr(el, 'space') ?? 0),
      color: colorOf(attr(el, 'color')),
    };
    shadow ||= isOn(attr(el, 'shadow'));
  }
  if (!Object.keys(sides).length) return null;
  const display = attr(pb, 'display') as PageBorderDisplay | null;
  return {
    sides,
    shadow,
    offsetFrom: attr(pb, 'offsetFrom') === 'page' ? 'page' : 'text',
    display: display && DISPLAYS.includes(display) ? display : 'allPages',
  };
}

/** The w:pgBorders element for these borders, sides in schema order; null when no side has a line. */
export function pageBordersElement(b: PageBorders | null): Element | null {
  if (!b || !PAGE_BORDER_SIDES.some(s => b.sides[s])) return null;
  const attrs: Record<string, string> = { offsetFrom: b.offsetFrom };
  if (b.display !== 'allPages') attrs['display'] = b.display;
  const pb = make('pgBorders', attrs);
  for (const name of PAGE_BORDER_SIDES) {
    const line = b.sides[name];
    if (!line) continue;
    const side = make(name, {
      val: line.val,
      sz: String(Math.round(line.sz)),
      space: String(Math.max(0, Math.min(MAX_BORDER_SPACE, Math.round(line.space)))),
      color: line.color,
    });
    if (b.shadow) side.setAttributeNS(W_NS, 'w:shadow', '1');
    pb.appendChild(side);
  }
  return pb;
}

/** A copy of a section's properties with these page borders in their schema place; null removes them. Other children are kept. */
export function withPageBorders(sect: Element | null, b: PageBorders | null): Element {
  const copy = (sect?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  const old = child(copy, 'pgBorders');
  if (old) copy.removeChild(old);
  const pb = pageBordersElement(b);
  if (!pb) return copy;
  let anchor: Element | null = null;
  for (const c of kids(copy)) if (c.namespaceURI === W_NS && SECT_BEFORE_BORDERS.includes(c.localName)) anchor = c;
  copy.insertBefore(pb, anchor ? anchor.nextSibling : copy.firstChild);
  return copy;
}

/** Whether a page shows its section's border, by w:display and whether it is the section's first page. */
export function bordersShown(display: PageBorderDisplay, firstOfSection: boolean): boolean {
  return display === 'allPages' || (display === 'firstPage') === firstOfSection;
}

/**
 * Word's page border shadow: a band along the right and bottom of the box, as wide as the thickest
 * line but at least 3 pt, set off by its own width. `box` is the border rectangle in pixels.
 */
export function borderShadow(box: Extract<Draw, { t: 'rect' }>): Draw | null {
  const b = box.borders;
  if (!b) return null;
  const lines = [b.top, b.left, b.bottom, b.right].filter((l): l is NonNullable<typeof l> => !!l && !hidden(l.style));
  if (!lines.length) return null;
  const size = Math.max(24, ...lines.map(l => l.size));
  const color = (b.right ?? b.bottom ?? lines[0]).color;
  const off = size / 6;
  const edge = { style: 'single', size, color, space: 0 };
  return { t: 'rect', x: box.x + off, y: box.y + off, w: box.w, h: box.h, borders: { right: edge, bottom: edge } };
}
