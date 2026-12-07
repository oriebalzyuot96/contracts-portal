/**
 * Normal appearances of form widgets: text fields (alignment, auto size, multiline, comb,
 * right-to-left text), list boxes, and check box / radio button on and off states.
 */
import type { PdfContext } from '../context';
import { formatNumber, PdfDict, type PdfObject } from '../objects';
import { frame, inset, lineHeight, measure, widgetStream, wrapText } from './appearance';
import { PADDING } from '../constants/interactive.constants';
import type {
  AppearanceFont,
  DefaultAppearance,
  TextAppearanceOptions,
  WidgetGeometry,
} from '../types/interactive-appearance.types';
import { CheckStyle } from '../enums/interactive-check-style.enum';
import { TextAlignment } from '../enums/interactive-text-alignment.enum';
import { fillOpFor } from './shared';

const f = formatNumber;

function resources(context: PdfContext, font: AppearanceFont): PdfDict {
  return context.obj({ Font: { [font.resourceName]: font.resource as PdfObject } });
}

/** Size that fills the height on one line and fits the width. */
function autoSingleLine(font: AppearanceFont, text: string, width: number, height: number): number {
  let size = height / ((font.ascent - font.descent) / 1000);
  const textWidth = text ? (measure(font, text) * size) / 1000 : 0;
  if (textWidth > width && textWidth > 0) size *= width / textWidth;
  return Math.max(4, Math.min(size, 1000));
}

function autoMultiline(font: AppearanceFont, text: string, width: number, height: number): number {
  for (let size = 12; size > 4; size -= 0.5) {
    if (wrapText(text, font, size, width).length * lineHeight(font, size) <= height) return size;
  }
  return 4;
}

/** The alignment to use: the field's own, else right for right-to-left text. */
function effectiveAlignment(options: TextAppearanceOptions, rtl: boolean): TextAlignment {
  if (options.alignment !== undefined) return options.alignment;
  return rtl ? TextAlignment.Right : TextAlignment.Left;
}

/** The normal appearance of a text field (or combo box) showing `value`. */
export function buildTextAppearance(
  context: PdfContext,
  geometry: WidgetGeometry,
  da: DefaultAppearance,
  font: AppearanceFont,
  value: string,
  options: TextAppearanceOptions = {}
) {
  const { width: w, height: h } = geometry;
  const text = options.password ? '*'.repeat([...value].length) : value;
  const pad = inset(geometry);
  const innerW = Math.max(0, w - 2 * pad - 2 * PADDING);
  const innerH = Math.max(0, h - 2 * pad - 2 * PADDING);
  const ops = [
    ...frame(geometry),
    '/Tx BMC',
    'q',
    `${f(pad)} ${f(pad)} ${f(w - 2 * pad)} ${f(h - 2 * pad)} re W n`,
  ];
  const rtl = text !== '' && font.isRightToLeft(text);
  const alignment = effectiveAlignment(options, rtl);
  const xFor = (lineWidth: number) =>
    alignment === TextAlignment.Center
      ? (w - lineWidth) / 2
      : alignment === TextAlignment.Right
        ? w - pad - PADDING - lineWidth
        : pad + PADDING;
  const width = (line: string, size: number) => (measure(font, line) * size) / 1000;
  const place = (x: number, y: number) => `1 0 0 1 ${f(x)} ${f(y)} Tm`;

  if (text) {
    ops.push('BT', fillOpFor(da.color) ?? '0 g');
    if (options.comb && options.comb > 0 && !options.multiline) {
      const cells = options.comb;
      const cellW = w / cells;
      const chars = [...text].slice(0, cells);
      let size = da.fontSize;
      if (!size) {
        size = autoSingleLine(font, '', innerW, innerH);
        const widest = Math.max(0, ...chars.map(ch => width(ch, size)));
        if (widest > cellW && widest > 0) size *= cellW / widest;
      }
      const y = (h - lineHeight(font, size)) / 2 - (font.descent / 1000) * size;
      ops.push(`/${font.resourceName} ${f(size)} Tf`);
      chars.forEach((ch, i) => {
        const cell = rtl ? cells - 1 - i : i;
        ops.push(place(cell * cellW + (cellW - width(ch, size)) / 2, y), font.show(ch, size, rtl));
      });
    } else if (options.multiline) {
      const size = da.fontSize || autoMultiline(font, text, innerW, innerH);
      const step = lineHeight(font, size);
      let y = h - pad - PADDING - (font.ascent / 1000) * size;
      ops.push(`/${font.resourceName} ${f(size)} Tf`);
      for (const paragraph of text.split(/\r\n|\r|\n/)) {
        const paragraphRtl = paragraph !== '' && font.isRightToLeft(paragraph);
        for (const line of wrapText(paragraph, font, size, innerW)) {
          if (y < pad - step) break;
          ops.push(place(xFor(width(line, size)), y), font.show(line, size, paragraphRtl));
          y -= step;
        }
      }
    } else {
      const line = text.replace(/\r\n|\r|\n/g, ' ');
      const size = da.fontSize || autoSingleLine(font, line, innerW, innerH);
      const y = (h - lineHeight(font, size)) / 2 - (font.descent / 1000) * size;
      ops.push(
        `/${font.resourceName} ${f(size)} Tf`,
        place(xFor(width(line, size)), y),
        font.show(line, size, rtl)
      );
    }
    ops.push('ET');
  }
  ops.push('Q', 'EMC');
  return widgetStream(context, geometry, ops, resources(context, font));
}

/** A frame without text, for a value no available font can show (the viewer regenerates it). */
export function buildBlankAppearance(context: PdfContext, geometry: WidgetGeometry) {
  return widgetStream(context, geometry, [...frame(geometry), '/Tx BMC', 'EMC']);
}

/** The normal appearance of a list box: its options from `topIndex`, the selected ones highlighted. */
export function buildListAppearance(
  context: PdfContext,
  geometry: WidgetGeometry,
  da: DefaultAppearance,
  font: AppearanceFont,
  options: readonly string[],
  selected: ReadonlySet<number>,
  topIndex: number,
  alignment?: TextAlignment
) {
  const { width: w, height: h } = geometry;
  const pad = inset(geometry);
  const size = da.fontSize || 12;
  const step = lineHeight(font, size);
  const color = fillOpFor(da.color) ?? '0 g';
  const ops = [
    ...frame(geometry),
    '/Tx BMC',
    'q',
    `${f(pad)} ${f(pad)} ${f(w - 2 * pad)} ${f(h - 2 * pad)} re W n`,
  ];
  let top = h - pad;
  for (let i = Math.max(0, topIndex); i < options.length && top > pad; i++) {
    if (selected.has(i)) {
      ops.push('0.6 0.75 0.85 rg', `${f(pad)} ${f(top - step)} ${f(w - 2 * pad)} ${f(step)} re f`);
    }
    const label = options[i];
    const rtl = label !== '' && font.isRightToLeft(label);
    const lineWidth = (measure(font, label) * size) / 1000;
    const align = alignment ?? (rtl ? TextAlignment.Right : TextAlignment.Left);
    const x =
      align === TextAlignment.Center
        ? (w - lineWidth) / 2
        : align === TextAlignment.Right
          ? w - pad - PADDING - lineWidth
          : pad + PADDING;
    const y = top - (font.ascent / 1000) * size;
    ops.push(
      'BT',
      color,
      `/${font.resourceName} ${f(size)} Tf`,
      `1 0 0 1 ${f(x)} ${f(y)} Tm`,
      font.show(label, size, rtl),
      'ET'
    );
    top -= step;
  }
  ops.push('Q', 'EMC');
  return widgetStream(context, geometry, ops, resources(context, font));
}

/**
 * On and off appearances of a check box or radio button: the ZapfDingbats glyph of /MK /CA
 * (a check for boxes, a dot for radios) centred in the frame.
 */
export function buildCheckAppearances(
  context: PdfContext,
  geometry: WidgetGeometry,
  zapf: AppearanceFont,
  color: number[],
  radio: boolean,
  caption?: string
) {
  const { width: w, height: h } = geometry;
  const off = widgetStream(context, geometry, frame(geometry));
  const fallback = radio ? CheckStyle.Circle : CheckStyle.Check;
  const glyph = caption && zapf.canEncode(caption) ? caption : fallback;
  const box = Math.min(w, h) - 2 * inset(geometry);
  const size = Math.max(1, box * (radio ? 0.6 : 0.8));
  const x = (w - zapf.widthOfTextAtSize(glyph, size)) / 2;
  const y = (h - (zapf.ascent / 1000) * size) / 2 + 0.05 * size;
  const on = widgetStream(
    context,
    geometry,
    [
      ...frame(geometry),
      'q',
      'BT',
      fillOpFor(color) ?? '0 g',
      `/${zapf.resourceName} ${f(size)} Tf`,
      `1 0 0 1 ${f(x)} ${f(y)} Tm`,
      zapf.show(glyph, size, false),
      'ET',
      'Q',
    ],
    resources(context, zapf)
  );
  return { on, off };
}
