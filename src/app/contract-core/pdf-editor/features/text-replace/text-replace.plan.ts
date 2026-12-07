import { StandardFontName, StandardFontMetrics } from '@contract-core/pdf-library';
import { TextDir } from '../../enums/text-dir.enum';
import { hasCharLook } from '../../pdf-char-look';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { hexToRgb, textDirection } from '../../pdf-text-edit';
import { type TextBox } from '../../models/text-edit-text-box.model';
import { type TextStyle } from '../../models/text-edit-text-style.model';
import { OverlayTextMode } from '../../enums/text-replace-overlay-text-mode.enum';
import { TextFontFile } from '../../enums/text-replace-text-font-file.enum';
import type { TableCellText } from '../../models/objects-table-cell-text.model';
import type { OverlayText } from '../../types/text-replace.types';

const SERIF_FONTS: ReadonlySet<TextStyle['font']> = new Set(['times', 'georgia']);

/** A text box: one that holds words, not a picture, shape, table, note or link. */
export function isTextBox(box: TextBox): boolean {
  return !box.kind || box.kind === 'text';
}

/** The embedded font closest to the box's look. */
export function fontFileFor(style: TextStyle): TextFontFile {
  if (SERIF_FONTS.has(style.font)) return style.bold ? TextFontFile.SerifBold : TextFontFile.Serif;
  return style.bold ? TextFontFile.SansBold : TextFontFile.Sans;
}

const STANDARD_SANS = new Set<TextStyle['font']>(['arial', 'tahoma', 'verdana']);
const NO_FONT_BYTES = new Uint8Array(0);

/**
 * The PDF standard font that matches the box's look, when the box's words are plain Latin text
 * every standard font can draw; null for Arabic or other scripts, a monospaced font or the app's
 * own font, which are embedded instead.
 */
export function standardFontFor(style: TextStyle, text: string): StandardFontName | null {
  const serif = SERIF_FONTS.has(style.font);
  if (!serif && !STANDARD_SANS.has(style.font)) return null;
  if (textDirection(text || ' ', style.dir) === TextDir.Rtl) return null;
  const name = serif
    ? style.bold
      ? StandardFontName.TimesRomanBold
      : StandardFontName.TimesRoman
    : style.bold
      ? StandardFontName.HelveticaBold
      : StandardFontName.Helvetica;
  return StandardFontMetrics.of(name).canEncode(text.replaceAll('\n', '')) ? name : null;
}

/**
 * Whether the box can be shown as real text instead of a picture: one look over the whole box,
 * one paragraph, and nothing the embedded fonts cannot draw (italics, a monospaced font, a
 * highlight, lines through or under the words, letter spacing).
 */
export function showsAsText(box: TextBox): boolean {
  const { style } = box;
  return (
    isTextBox(box) &&
    !box.runs?.length &&
    !box.text.includes('\n') &&
    !style.italic &&
    !style.underline &&
    !style.strike &&
    !style.highlight &&
    !style.letterSpacing &&
    !hasCharLook(style) &&
    style.font !== 'courier'
  );
}

/** The box's text as the page should hold it, at `rect` (the box's drawn place). */
export function overlayTextFor(
  box: TextBox,
  rect: PdfRect,
  font: Uint8Array | null,
  wrap = false
): OverlayText {
  const { style } = box;
  const standardFont = standardFontFor(style, box.text);
  return {
    mode: showsAsText(box) ? OverlayTextMode.Visible : OverlayTextMode.Hidden,
    font: font ?? NO_FONT_BYTES,
    ...(standardFont ? { standardFont } : {}),
    text: box.text,
    rect,
    size: style.size,
    lineHeight: style.lineHeight,
    color: hexToRgb(style.color),
    rtl: textDirection(box.text || ' ', style.dir) === TextDir.Rtl,
    align: style.align,
    indent: style.indent ?? 0,
    ...(wrap ? { wrap } : {}),
  };
}

/** Whether two rects overlap. */
export function overlapsRect(a: PdfRect, b: PdfRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * A table's cell words as hidden text over the table's picture, row by row, so the table can be
 * searched and read out. `origin` is the table's top-left corner on the page.
 */
export function tableCellOverlays(
  box: TextBox,
  cells: readonly TableCellText[],
  origin: { readonly x: number; readonly y: number },
  font: Uint8Array
): OverlayText[] {
  const { style } = box;
  return cells.map(cell => ({
    mode: OverlayTextMode.Hidden,
    font,
    text: cell.text,
    rect: { ...cell.rect, x: origin.x + cell.rect.x, y: origin.y + cell.rect.y },
    size: style.size,
    lineHeight: style.lineHeight,
    color: hexToRgb(style.color),
    rtl: textDirection(cell.text, style.dir) === TextDir.Rtl,
    align: style.align,
    indent: 0,
  }));
}
