/**
 * Shared pieces of generated widget appearances (ISO 32000-1 12.7.3.3): the /DA string, the
 * widget's geometry from /Rect, /MK and /BS, its background and border, and line wrapping.
 */
import type { PdfContext } from '../context';
import { formatNumber, PdfArray, PdfDict } from '../objects';
import type { AppearanceFont, DefaultAppearance, WidgetGeometry } from '../types/interactive-appearance.types';
import { BorderStyle } from '../enums/interactive-border-style.enum';
import { WidgetRotation } from '../enums/interactive-widget-rotation.enum';
import { fillOpFor, formXObject, numberOr, rectOf, strokeOpFor } from './shared';

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/** Reads a /DA string: the font and size of its last Tf, the colour of its last g / rg / k. */
export function parseDefaultAppearance(da: string | undefined): DefaultAppearance {
  const out: DefaultAppearance = { fontSize: 0, color: [0] };
  if (!da) return out;
  const tokens = da.slice(0, 4096).match(/\/[^\s/[\]()<>{}%]*|[^\s/[\]()<>{}%]+/g) ?? [];
  const operands: string[] = [];
  for (const token of tokens) {
    if (token.startsWith('/') || NUMBER.test(token)) {
      operands.push(token);
      continue;
    }
    if (token === 'Tf' && operands.length >= 2) {
      const name = operands[operands.length - 2];
      const size = Number(operands[operands.length - 1]);
      if (name.startsWith('/')) {
        out.fontName = name
          .slice(1)
          .replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
            String.fromCharCode(parseInt(hex, 16))
          );
      }
      out.fontSize = Number.isFinite(size) && size >= 0 ? size : 0;
    } else if (token === 'g' || token === 'rg' || token === 'k') {
      const n = token === 'g' ? 1 : token === 'rg' ? 3 : 4;
      const values = operands.slice(-n).map(Number);
      if (operands.length >= n && values.every(Number.isFinite)) out.color = values;
    }
    operands.length = 0;
  }
  return out;
}

export function formatDefaultAppearance(da: DefaultAppearance): string {
  return `/${da.fontName ?? 'Helv'} ${formatNumber(da.fontSize)} Tf ${fillOpFor(da.color) ?? '0 g'}`;
}

const ROTATIONS: readonly number[] = Object.values(WidgetRotation).filter(
  (v): v is number => typeof v === 'number'
);

/** A rotation in degrees as one of the four quarter turns. */
export function quarterTurn(degrees: number): WidgetRotation {
  const r = (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
  return ROTATIONS.includes(r) ? (r as WidgetRotation) : WidgetRotation.None;
}

export function widgetGeometry(context: PdfContext, widget: PdfDict): WidgetGeometry | undefined {
  const rect = rectOf(widget.get('Rect'), context);
  if (!rect) return undefined;
  const mk = widget.lookupMaybe('MK', PdfDict);
  const rotation = quarterTurn(numberOr(mk?.lookup('R'), 0));
  const bs = widget.lookupMaybe('BS', PdfDict);
  const borderArray = widget.lookupMaybe('Border', PdfArray)?.asNumbers();
  const fromArray = borderArray && borderArray.length >= 3 ? borderArray[2] : 1;
  const borderWidth = Math.max(0, bs?.number('W') ?? fromArray);
  const colors = (key: string) => {
    const values = mk?.lookupMaybe(key, PdfArray)?.asNumbers();
    return values && values.length && values.every(Number.isFinite) ? values : undefined;
  };
  const swapped = rotation === WidgetRotation.Quarter || rotation === WidgetRotation.ThreeQuarters;
  return {
    width: swapped ? rect.height : rect.width,
    height: swapped ? rect.width : rect.height,
    rotation,
    borderWidth: Number.isFinite(borderWidth) ? borderWidth : 1,
    borderStyle: bs?.name('S') ?? BorderStyle.Solid,
    background: colors('BG'),
    border: colors('BC'),
  };
}

/** The /Matrix that turns a box drawn upright by a quarter turn. */
export function rotationMatrix(rotation: WidgetRotation): number[] | undefined {
  switch (rotation) {
    case WidgetRotation.Quarter:
      return [0, 1, -1, 0, 0, 0];
    case WidgetRotation.Half:
      return [-1, 0, 0, -1, 0, 0];
    case WidgetRotation.ThreeQuarters:
      return [0, -1, 1, 0, 0, 0];
    default:
      return undefined;
  }
}

const f = formatNumber;

/** Background fill and border of a widget. */
export function frame(geometry: WidgetGeometry): string[] {
  const { width: w, height: h, borderWidth: bw } = geometry;
  const ops: string[] = [];
  const fill = geometry.background && fillOpFor(geometry.background);
  if (fill) ops.push(fill, `0 0 ${f(w)} ${f(h)} re f`);
  const stroke = geometry.border && bw > 0 ? strokeOpFor(geometry.border) : undefined;
  if (stroke) {
    const dashed = geometry.borderStyle === BorderStyle.Dashed;
    ops.push(stroke, `${f(bw)} w`);
    if (dashed) ops.push('[3] 0 d');
    if (geometry.borderStyle === BorderStyle.Underline) {
      ops.push(`0 ${f(bw / 2)} m ${f(w)} ${f(bw / 2)} l S`);
    } else {
      ops.push(`${f(bw / 2)} ${f(bw / 2)} ${f(w - bw)} ${f(h - bw)} re S`);
    }
    if (dashed) ops.push('[] 0 d');
  }
  return ops;
}
export function inset(geometry: WidgetGeometry): number {
  return geometry.border && geometry.borderWidth > 0 ? geometry.borderWidth : 0;
}

export function lineHeight(font: AppearanceFont, size: number): number {
  return ((font.ascent - font.descent) / 1000) * size;
}

/** An appearance stream of the widget's box, turned by its /MK /R. */
export function widgetStream(
  context: PdfContext,
  geometry: WidgetGeometry,
  ops: string[],
  resources?: PdfDict
) {
  const bbox: [number, number, number, number] = [0, 0, geometry.width, geometry.height];
  return formXObject(
    context,
    bbox,
    ops.join('\n') + '\n',
    resources,
    rotationMatrix(geometry.rotation)
  );
}

const MEASURE_LIMIT = 20_000;
const measures = new WeakMap<AppearanceFont, Map<string, number>>();

/** Width of a piece of text at 1000 points, remembered per font (widths scale with the size). */
export function measure(font: AppearanceFont, text: string): number {
  let cache = measures.get(font);
  if (!cache) {
    cache = new Map();
    measures.set(font, cache);
  }
  let width = cache.get(text);
  if (width === undefined) {
    width = font.widthOfTextAtSize(text, 1000);
    if (cache.size < MEASURE_LIMIT) cache.set(text, width);
  }
  return width;
}

/**
 * Wraps text to lines no wider than `width`: words first, then characters for a word that cannot
 * fit. Each word is measured once (a space ends Arabic joining, so words measure independently),
 * which keeps wrapping linear in the length of the text.
 */
export function wrapText(
  text: string,
  font: AppearanceFont,
  size: number,
  width: number
): string[] {
  const lines: string[] = [];
  const limit = (width * 1000) / size;
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    let line = '';
    let lineWidth = 0;
    for (const token of paragraph.split(/(\s+)/)) {
      if (!token) continue;
      const tokenWidth = measure(font, token);
      if (lineWidth + tokenWidth <= limit) {
        line += token;
        lineWidth += tokenWidth;
        continue;
      }
      if (line.trim()) lines.push(line.replace(/\s+$/, ''));
      line = '';
      lineWidth = 0;
      if (/^\s+$/.test(token)) continue;
      if (tokenWidth <= limit) {
        line = token;
        lineWidth = tokenWidth;
        continue;
      }
      for (const ch of token) {
        const chWidth = measure(font, ch);
        if (line && lineWidth + chWidth > limit) {
          lines.push(line);
          line = '';
          lineWidth = 0;
        }
        line += ch;
        lineWidth += chWidth;
      }
    }
    lines.push(line.replace(/\s+$/, ''));
    if (lines.length > 10_000) break;
  }
  return lines;
}
