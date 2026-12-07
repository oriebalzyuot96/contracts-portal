/** Appearance content of text, date and dropdown fields, and of list boxes. */
import { fillColorOp } from '../graphics';
import { borderInset, clipOps, f, frameOps, lineHeight } from './appearance-common';
import { TEXT_PADDING } from '../constants/form-builder.constants';
import type { ListAppearanceInput, TextAppearanceInput, WidgetStyle } from '../types/form-builder-appearance.types';
import { FormTextAlign } from '../enums/form-builder-form-text-align.enum';
import { drawableText } from './fonts';
import type { FormFont } from '../types/form-builder-fonts.types';
import type { WidgetBox } from '../types/form-builder-geometry.types';

const MIN_AUTO_SIZE = 4;
const MAX_AUTO_MULTILINE = 12;
const LIST_AUTO_SIZE = 12;
const MAX_LINES = 10_000;
const HIGHLIGHT = '0.6 0.75 0.85 rg';

/** Wraps text to lines no wider than `width`: at spaces first, inside a word that cannot fit. */
export function wrapLines(text: string, font: FormFont, size: number, width: number): string[] {
  const lines: string[] = [];
  const fits = (line: string) => font.widthOf(line, size) <= width;
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    let line = '';
    for (const token of paragraph.split(/(\s+)/)) {
      if (!token) continue;
      if (fits(line + token)) {
        line += token;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (/^\s+$/.test(token)) continue;
      if (fits(token)) {
        line = token;
        continue;
      }
      for (const ch of token) {
        if (line && !fits(line + ch)) {
          lines.push(line);
          line = '';
        }
        line += ch;
      }
    }
    lines.push(line.trimEnd());
    if (lines.length > MAX_LINES) break;
  }
  return lines;
}

/** The size that fills the height on one line, reduced until the text fits the width. */
export function autoSingleLineSize(
  font: FormFont,
  text: string,
  width: number,
  height: number
): number {
  let size = height / ((font.ascent - font.descent) / 1000);
  const textWidth = text ? font.widthOf(text, size) : 0;
  if (textWidth > width && textWidth > 0) size *= width / textWidth;
  return Math.max(MIN_AUTO_SIZE, Math.min(size, 1000));
}

function autoMultilineSize(font: FormFont, text: string, width: number, height: number): number {
  for (let size = MAX_AUTO_MULTILINE; size > MIN_AUTO_SIZE; size -= 0.5)
    if (wrapLines(text, font, size, width).length * lineHeight(font, size) <= height) return size;
  return MIN_AUTO_SIZE;
}

function lineX(box: WidgetBox, style: WidgetStyle, align: FormTextAlign, width: number): number {
  const edge = borderInset(style) + TEXT_PADDING;
  if (align === FormTextAlign.Center) return (box.width - width) / 2;
  return align === FormTextAlign.Right ? box.width - edge - width : edge;
}

const setFont = (font: FormFont, size: number) => `/${font.resourceName} ${f(size)} Tf`;
const moveTo = (x: number, y: number) => `1 0 0 1 ${f(x)} ${f(y)} Tm`;

/**
 * The content of a text widget: frame, then the text inside `/Tx BMC ... EMC`, clipped to the
 * border, on one line, wrapped, or in comb cells.
 */
export function textAppearanceOps(
  box: WidgetBox,
  style: WidgetStyle,
  value: string,
  input: TextAppearanceInput
): string[] {
  const { font, align } = input;
  const { width: w, height: h } = box;
  const clean = drawableText(value);
  const text = input.password ? '*'.repeat(Array.from(clean).length) : clean;
  const inset = borderInset(style);
  const innerW = Math.max(0, w - 2 * inset - 2 * TEXT_PADDING);
  const innerH = Math.max(0, h - 2 * inset - 2 * TEXT_PADDING);
  const ops = [...frameOps(box, style), '/Tx BMC', 'q', ...clipOps(box, style)];
  if (text) {
    ops.push('BT', fillColorOp(input.color));
    if (input.comb && input.comb > 0 && !input.multiline) {
      const cellW = w / input.comb;
      const chars = Array.from(text.replace(/\r|\n/g, '')).slice(0, input.comb);
      let size = input.fontSize;
      if (!size) {
        size = autoSingleLineSize(font, '', innerW, innerH);
        const widest = Math.max(0, ...chars.map(ch => font.widthOf(ch, size)));
        if (widest > cellW && widest > 0) size *= cellW / widest;
      }
      const y = (h - lineHeight(font, size)) / 2 - (font.descent / 1000) * size;
      ops.push(setFont(font, size));
      chars.forEach((ch, i) => {
        const x = i * cellW + (cellW - font.widthOf(ch, size)) / 2;
        ops.push(moveTo(x, y), font.show(ch, size));
      });
    } else if (input.multiline) {
      const size = input.fontSize || autoMultilineSize(font, text, innerW, innerH);
      const step = lineHeight(font, size);
      let y = h - inset - TEXT_PADDING - (font.ascent / 1000) * size;
      ops.push(setFont(font, size));
      for (const line of wrapLines(text, font, size, innerW)) {
        if (y < inset - step) break;
        if (line)
          ops.push(
            moveTo(lineX(box, style, align, font.widthOf(line, size)), y),
            font.show(line, size)
          );
        y -= step;
      }
    } else {
      const line = text.replace(/\r\n|\r|\n/g, ' ');
      const size = input.fontSize || autoSingleLineSize(font, line, innerW, innerH);
      const y = (h - lineHeight(font, size)) / 2 - (font.descent / 1000) * size;
      ops.push(
        setFont(font, size),
        moveTo(lineX(box, style, align, font.widthOf(line, size)), y),
        font.show(line, size)
      );
    }
    ops.push('ET');
  }
  ops.push('Q', 'EMC');
  return ops;
}

/** A frame with an empty marked-content section, for a value the viewer has to draw. */
export function blankTextAppearanceOps(box: WidgetBox, style: WidgetStyle): string[] {
  return [...frameOps(box, style), '/Tx BMC', 'EMC'];
}

/** The content of a list box: the rows that fit from the top, selected rows highlighted. */
export function listAppearanceOps(
  box: WidgetBox,
  style: WidgetStyle,
  rows: readonly string[],
  input: ListAppearanceInput
): string[] {
  const { font } = input;
  const inset = borderInset(style);
  const size = input.fontSize || LIST_AUTO_SIZE;
  const step = lineHeight(font, size);
  const ops = [...frameOps(box, style), '/Tx BMC', 'q', ...clipOps(box, style)];
  let top = box.height - inset;
  for (let i = 0; i < rows.length && top > inset; i++) {
    const row = drawableText(rows[i]).replace(/\r|\n/g, ' ');
    if (input.selected.has(i))
      ops.push(
        HIGHLIGHT,
        `${f(inset)} ${f(top - step)} ${f(box.width - 2 * inset)} ${f(step)} re`,
        'f'
      );
    if (row) {
      const x = lineX(box, style, input.align, font.widthOf(row, size));
      const y = top - (font.ascent / 1000) * size;
      ops.push(
        'BT',
        fillColorOp(input.color),
        setFont(font, size),
        moveTo(x, y),
        font.show(row, size),
        'ET'
      );
    }
    top -= step;
  }
  ops.push('Q', 'EMC');
  return ops;
}
